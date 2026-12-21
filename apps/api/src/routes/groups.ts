import type { FastifyInstance } from 'fastify';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { CELL_AREA_M2, EMPIRE_COLORS, presenceCell } from '@empire/shared';
import { one, q, tx } from '../db';
import { bad, conflict, forbidden, notFound, pageQuery, parse, userId, uuid } from '../http';
import { notify } from '../services/notify';
import { grantAchievement } from '../services/progress';
import { saveImage } from '../uploads';
import { postSystemMessage } from '../services/chat';
import { crestSchema } from './me';
import { regionsForPoint } from '../services/regions';

const groupName = z.string().trim().min(3).max(40);

async function addMember(c: PoolClient, groupId: string, uid: string, role: 'leader' | 'member') {
  const inGroup = await one(`SELECT group_id FROM users WHERE id = $1 FOR UPDATE`, [uid], c);
  if (inGroup?.group_id) throw conflict('Leave your current group first');
  const g = await one(`SELECT max_members, (SELECT COUNT(*) FROM group_members WHERE group_id = $1)::int AS n FROM groups WHERE id = $1 FOR UPDATE`, [groupId], c);
  if (!g) throw notFound('Group not found');
  if (g.n >= g.max_members) throw conflict('This group is full');
  await q(`INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, $3)`, [groupId, uid, role], c);
  await q(`UPDATE users SET group_id = $2 WHERE id = $1`, [uid, groupId], c);
}

/** Remove a member; their personal territory stays theirs but no longer counts for the group. */
async function removeMember(c: PoolClient, groupId: string, uid: string) {
  await q(`DELETE FROM group_members WHERE group_id = $1 AND user_id = $2`, [groupId, uid], c);
  await q(`UPDATE users SET group_id = NULL WHERE id = $1 AND group_id = $2`, [uid, groupId], c);
  const moved = await q(`UPDATE territory_cells SET owner_group_id = NULL WHERE owner_user_id = $1 AND owner_group_id = $2 RETURNING h3`, [uid, groupId], c);
  if (moved.length) await q(`UPDATE groups SET cells_owned = GREATEST(0, cells_owned - $2) WHERE id = $1`, [groupId, moved.length], c);
}

function serializeGroup(g: any) {
  return {
    id: g.id, name: g.name, description: g.description, logoUrl: g.logo_url, color: g.color, leaderId: g.leader_id,
    isPublic: g.is_public, maxMembers: g.max_members, cityId: g.city_id, xp: Number(g.xp),
    totalDistanceM: g.total_distance_m, cellsOwned: g.cells_owned, areaM2: Math.round(g.cells_owned * CELL_AREA_M2),
    members: g.members ?? undefined, createdAt: g.created_at, crest: g.crest ?? {}, districtId: g.district_id, district: g.district_name,
  };
}

export async function groupRoutes(app: FastifyInstance) {
  app.post('/groups', async (req) => {
    const me = userId(req);
    const b = parse(z.object({
      name: groupName, description: z.string().max(280).optional(), isPublic: z.boolean().default(true),
      color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
      home: z.object({ lat: z.number(), lng: z.number() }).optional(),
      crest: crestSchema.optional(),
    }), req.body);
    return tx(async (c) => {
      const u = await one(`SELECT city_id, district_id FROM users WHERE id = $1`, [me], c);
      const g = await one(
        `INSERT INTO groups (name, description, is_public, color, leader_id, home_h3, city_id, crest, district_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [b.name, b.description ?? null, b.isPublic, b.color ?? EMPIRE_COLORS[Math.floor(Math.random() * EMPIRE_COLORS.length)],
          me, b.home ? presenceCell(b.home) : null, u?.city_id ?? null, b.crest ?? {},
          b.home ? (await regionsForPoint(b.home.lat, b.home.lng, c)).districtId : u?.district_id ?? null], c);
      await postSystemMessage(c, g.id, `👑 The alliance ${b.name} has been founded. Plan your conquests here.`);
      await addMember(c, g.id, me, 'leader');
      await grantAchievement(c, me, 'group_founder');
      return serializeGroup(g);
    });
  });

  /** Discover groups: search, by city, or near a coarse location. */
  app.get('/groups', async (req) => {
    const b = parse(pageQuery.extend({ q: z.string().max(40).optional(), cityId: z.string().optional(), districtId: z.string().max(80).optional() }), req.query);
    const rows = await q(
      `SELECT g.*, d.name AS district_name, (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id)::int AS members
         FROM groups g LEFT JOIN regions d ON d.id = g.district_id
        WHERE g.is_public AND ($1::text IS NULL OR g.name ILIKE '%' || $1 || '%') AND ($2::text IS NULL OR g.city_id = $2)
          AND ($5::text IS NULL OR g.district_id = $5)
        ORDER BY g.cells_owned DESC, g.created_at DESC LIMIT $3 OFFSET $4`,
      [b.q ?? null, b.cityId ?? null, b.limit, b.offset, b.districtId ?? null]);
    return rows.map(serializeGroup);
  });

  app.get('/groups/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const g = await one(`SELECT g.*, d.name AS district_name, (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id)::int AS members FROM groups g LEFT JOIN regions d ON d.id = g.district_id WHERE g.id = $1`, [id]);
    if (!g) throw notFound('Group not found');
    const me = req.user?.id;
    const isMember = me ? !!(await one(`SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2`, [id, me])) : false;
    if (!g.is_public && !isMember) throw notFound('Group not found');
    const members = await q(
      `SELECT m.user_id, m.role, m.distance_m, m.cells_claimed, m.xp, m.joined_at, u.username, u.empire_name, u.avatar_url, u.color, u.level
         FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = $1 ORDER BY m.xp DESC`, [id]);
    const rank = await one(`SELECT COUNT(*)::int + 1 AS rank FROM groups WHERE cells_owned > $1`, [g.cells_owned]);
    const achievements = await q(`SELECT key, earned_at FROM group_achievements WHERE group_id = $1`, [id]);
    return {
      ...serializeGroup(g), isMember, rank: rank.rank, achievements,
      memberList: members.map((m) => ({
        userId: m.user_id, role: m.role, username: m.username, empireName: m.empire_name, avatarUrl: m.avatar_url,
        color: m.color, level: m.level, distanceM: m.distance_m, cellsClaimed: m.cells_claimed, xp: Number(m.xp), joinedAt: m.joined_at,
      })),
    };
  });

  app.get('/groups/:id/activity', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const p = parse(pageQuery, req.query);
    return q(
      `SELECT s.id, s.user_id, u.username, u.avatar_url, s.activity_type, s.distance_m, s.new_cells, s.ended_at
         FROM activity_sessions s JOIN users u ON u.id = s.user_id
        WHERE s.group_id = $1 AND s.status = 'verified' ORDER BY s.ended_at DESC LIMIT $2 OFFSET $3`,
      [id, p.limit, p.offset]);
  });

  app.patch('/groups/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({
      name: groupName.optional(), description: z.string().max(280).optional(), isPublic: z.boolean().optional(),
      color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(), maxMembers: z.number().int().min(2).max(200).optional(),
      crest: crestSchema.optional(),
    }), req.body);
    const g = await one(`SELECT leader_id FROM groups WHERE id = $1`, [id]);
    if (!g) throw notFound();
    if (g.leader_id !== userId(req)) throw forbidden('Only the group leader can edit the group');
    const r = await one(
      `UPDATE groups SET name = COALESCE($2, name), description = COALESCE($3, description), is_public = COALESCE($4, is_public),
              color = COALESCE($5, color), max_members = COALESCE($6, max_members), crest = COALESCE($7, crest) WHERE id = $1 RETURNING *`,
      [id, b.name ?? null, b.description ?? null, b.isPublic ?? null, b.color ?? null, b.maxMembers ?? null, b.crest ?? null]);
    return serializeGroup(r);
  });

  app.post('/groups/:id/logo', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const g = await one(`SELECT leader_id FROM groups WHERE id = $1`, [id]);
    if (!g) throw notFound();
    if (g.leader_id !== userId(req)) throw forbidden('Only the group leader can change the logo');
    const url = await saveImage(req, 'logos');
    await q(`UPDATE groups SET logo_url = $2 WHERE id = $1`, [id, url]);
    return { logoUrl: url };
  });

  app.post('/groups/:id/join', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const me = userId(req);
    return tx(async (c) => {
      const g = await one(`SELECT is_public, leader_id, name FROM groups WHERE id = $1`, [id], c);
      if (!g) throw notFound('Group not found');
      if (!g.is_public) {
        const inv = await one(`SELECT id FROM group_invites WHERE group_id = $1 AND invitee_id = $2 AND status = 'pending'`, [id, me], c);
        if (!inv) throw forbidden('This group is invite-only');
        await q(`DELETE FROM group_invites WHERE id = $1`, [inv.id], c);
      }
      await addMember(c, id, me, 'member');
      const u = await one(`SELECT username FROM users WHERE id = $1`, [me], c);
      await notify(g.leader_id, 'group_join', 'New empire member', `${u.username} joined ${g.name}`, { groupId: id, userId: me }, c);
      await postSystemMessage(c, id, `🛡️ ${u.username} has sworn allegiance to the alliance`);
      return { joined: true };
    });
  });

  app.post('/groups/:id/leave', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const me = userId(req);
    return tx(async (c) => {
      const g = await one(`SELECT leader_id FROM groups WHERE id = $1`, [id], c);
      if (!g) throw notFound();
      if (g.leader_id === me) {
        const next = await one(`SELECT user_id FROM group_members WHERE group_id = $1 AND user_id <> $2 ORDER BY xp DESC LIMIT 1`, [id, me], c);
        if (!next) {
          await removeMember(c, id, me);
          await q(`DELETE FROM groups WHERE id = $1`, [id], c);
          return { left: true, groupDeleted: true };
        }
        await q(`UPDATE groups SET leader_id = $2 WHERE id = $1`, [id, next.user_id], c);
        await q(`UPDATE group_members SET role = 'leader' WHERE group_id = $1 AND user_id = $2`, [id, next.user_id], c);
        await notify(next.user_id, 'group_leader', 'You are now group leader', 'The previous leader left and passed you the crown.', { groupId: id }, c);
      }
      await removeMember(c, id, me);
      const lu = await one(`SELECT username FROM users WHERE id = $1`, [me], c);
      await postSystemMessage(c, id, `${lu.username} has left the alliance`);
      return { left: true };
    });
  });

  app.delete('/groups/:id/members/:userId', async (req) => {
    const { id, userId: target } = parse(z.object({ id: uuid, userId: uuid }), req.params);
    const me = userId(req);
    return tx(async (c) => {
      const g = await one(`SELECT leader_id FROM groups WHERE id = $1`, [id], c);
      if (!g) throw notFound();
      if (g.leader_id !== me) throw forbidden('Only the leader can remove members');
      if (target === me) throw bad('Use leave instead');
      await removeMember(c, id, target);
      return { removed: true };
    });
  });

  app.post('/groups/:id/invites', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ username: z.string().min(3).max(24) }), req.body);
    const me = userId(req);
    return tx(async (c) => {
      const member = await one(`SELECT g.name FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.group_id = $1 AND m.user_id = $2`, [id, me], c);
      if (!member) throw forbidden('Only members can invite');
      const target = await one(`SELECT id FROM users WHERE username = $1`, [b.username], c);
      if (!target) throw notFound('No player with that username');
      const inv = await one(
        `INSERT INTO group_invites (group_id, inviter_id, invitee_id) VALUES ($1, $2, $3)
         ON CONFLICT (group_id, invitee_id, status) DO UPDATE SET created_at = now() RETURNING id`, [id, me, target.id], c);
      const inviter = await one(`SELECT username FROM users WHERE id = $1`, [me], c);
      await notify(target.id, 'group_invite', 'Empire invitation', `${inviter.username} invited you to join ${member.name}`, { groupId: id, inviteId: inv.id }, c);
      return { inviteId: inv.id };
    });
  });

  app.get('/me/invites', async (req) =>
    q(`SELECT i.id, i.group_id, g.name AS group_name, g.logo_url, g.color, u.username AS inviter, i.created_at
         FROM group_invites i JOIN groups g ON g.id = i.group_id JOIN users u ON u.id = i.inviter_id
        WHERE i.invitee_id = $1 AND i.status = 'pending' ORDER BY i.created_at DESC`, [userId(req)]));

  app.post('/invites/:id/:action', async (req) => {
    const { id, action } = parse(z.object({ id: uuid, action: z.enum(['accept', 'decline']) }), req.params);
    const me = userId(req);
    return tx(async (c) => {
      const inv = await one(`SELECT * FROM group_invites WHERE id = $1 AND invitee_id = $2 AND status = 'pending' FOR UPDATE`, [id, me], c);
      if (!inv) throw notFound('Invite not found');
      if (action === 'decline') {
        await q(`DELETE FROM group_invites WHERE id = $1`, [id], c);
        return { declined: true };
      }
      await q(`DELETE FROM group_invites WHERE id = $1`, [id], c);
      await addMember(c, inv.group_id, me, 'member');
      const nu = await one(`SELECT username FROM users WHERE id = $1`, [me], c);
      await postSystemMessage(c, inv.group_id, `🛡️ ${nu.username} has sworn allegiance to the alliance`);
      return { joined: true, groupId: inv.group_id };
    });
  });
}
