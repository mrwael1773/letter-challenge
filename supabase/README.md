# Online multiplayer backend

The online mode uses the Supabase project `llgeeqftjkbxrvhqdmpy`.

## Components

- `supabase/functions/online-rooms/index.ts`: Edge Function source. Room creation, joining, snapshots, word submission, and turn timeouts are handled server-side.
- `public.online_rooms`: private game state. Direct client SELECT access is revoked.
- `public.online_room_tokens`: hashed player tokens. Direct client access is revoked.
- `public.online_room_pulses`: contains only a room UUID, a one-way channel key, and a version counter. It is the only online table exposed to Realtime subscribers.
- The browser uses the publishable key only. The service-role key remains inside the Edge Function environment.
- The local game downloads `dictionary.js` only when a local match starts; online matches do not download the full dictionary.
- The build creates `dictionary-shards/` by first Arabic letter. The Edge Function loads only the needed shards and caches up to six recently used shards per warm runtime.
- GitHub Actions validates every generated shard and includes the shard directory in the Pages artifact.

## Applied database migrations

The following migrations are recorded in the linked Supabase project:

| Version | Name |
|---|---|
| 20261202201600 | create_online_multiplayer_rooms |
| 20261202201841 | include_used_words_in_room_snapshot |
| 20261202202019 | restrict_room_rpc_to_server_role |
| 20261202202508 | enforce_online_turn_deadlines |
| 20261202202530 | allow_room_member_to_advance_expired_turn |
| 20261202202651 | secure_online_rooms_with_private_realtime |
| 20261202202839 | replace_private_broadcast_with_room_pulses |
| 20261202202910 | restrict_room_pulse_trigger_function |
| 20261202202931 | create_host_room_pulse_on_room_creation |
| 20261202202944 | increase_online_room_code_entropy |
| 20261202203147 | end_online_match_after_three_timeouts |
| 20261202203253 | cleanup_expired_online_rooms_on_create |
| 20261202203424 | include_player_seat_in_private_room_snapshot |
| 20261202203503 | include_database_clock_in_room_snapshot |

The initial database migrations were applied during backend setup before this repository-side record was added. The Supabase migration history is the deployment record; do not replay these migrations blindly against an already provisioned project.
