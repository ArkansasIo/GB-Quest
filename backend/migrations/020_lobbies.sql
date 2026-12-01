-- Shared pre-game lobbies for every group activity: dungeons, raids, PvP, world events and custom groups.
-- Players gather in a lobby, choose roles (and teams for PvP), ready up and chat; the leader then launches
-- the lobby into the matching system (dungeon group, raid group or PvP match). One open lobby per character.
CREATE TABLE IF NOT EXISTS lobbies (
  id uuid PRIMARY KEY,
  realm_id varchar(24) NOT NULL REFERENCES realms(id) ON DELETE CASCADE,
  kind varchar(12) NOT NULL CHECK (kind IN ('dungeon','raid','pvp','event','custom')),
  activity_id varchar(64) NOT NULL,
  title varchar(40) NOT NULL DEFAULT '',
  leader_character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  max_players smallint NOT NULL CHECK (max_players BETWEEN 2 AND 40),
  min_level smallint NOT NULL DEFAULT 1 CHECK (min_level BETWEEN 1 AND 720),
  difficulty varchar(16) NOT NULL DEFAULT 'normal' CHECK (difficulty IN ('story','normal','heroic','mythic')),
  join_code varchar(8) NOT NULL,
  status varchar(12) NOT NULL DEFAULT 'open' CHECK (status IN ('open','launched','closed')),
  launch_ref jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  launched_at timestamptz,
  closed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS lobbies_open_join_code_idx ON lobbies(join_code) WHERE status='open';
CREATE INDEX IF NOT EXISTS lobbies_realm_status_idx ON lobbies(realm_id,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS lobby_members (
  lobby_id uuid NOT NULL REFERENCES lobbies(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  role varchar(8) NOT NULL DEFAULT 'damage' CHECK (role IN ('tank','healer','damage','support')),
  team char(1) CHECK (team IN ('a','b')),
  ready boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lobby_id,character_id),
  UNIQUE (character_id)
);
CREATE INDEX IF NOT EXISTS lobby_members_lobby_joined_idx ON lobby_members(lobby_id,joined_at,character_id);

CREATE TABLE IF NOT EXISTS lobby_invites (
  id uuid PRIMARY KEY,
  lobby_id uuid NOT NULL REFERENCES lobbies(id) ON DELETE CASCADE,
  inviter_character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  invitee_character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  status varchar(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (inviter_character_id <> invitee_character_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS lobby_invites_one_pending_idx ON lobby_invites(lobby_id,invitee_character_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS lobby_invites_inbox_idx ON lobby_invites(invitee_character_id,expires_at) WHERE status='pending';

CREATE TABLE IF NOT EXISTS lobby_messages (
  id bigserial PRIMARY KEY,
  lobby_id uuid NOT NULL REFERENCES lobbies(id) ON DELETE CASCADE,
  character_id uuid REFERENCES characters(id) ON DELETE SET NULL,
  body varchar(200) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lobby_messages_lobby_idx ON lobby_messages(lobby_id,id DESC);
