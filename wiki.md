# PROJECT_X Wiki

Running notes for developers and AI assistants working on PROJECT_X. Every change that affects
architecture, APIs, database schema, environment variables or dependencies gets an entry in the
**Changelog** below (newest first). Keep entries short: what changed, why, and where.

## Project overview

PROJECT_X is a sports social + sports ecosystem mobile application, built module by module.

| Layer    | Stack                                        | Location    |
| -------- | -------------------------------------------- | ----------- |
| Mobile   | React Native (iOS + Android), TypeScript     | `frontend/` |
| API      | Node.js, TypeScript, REST (`/api/v1/...`)    | `backend/`  |
| Database | PostgreSQL (only database; no MongoDB)       | —           |
| Docs     | Supporting documentation, design references  | `docs/`     |

### Module roadmap

1. **Authentication** — done (see below)
2. **Profile** (Module 1) and **friendly-match scoring for all six sports** (Module 2) — done; basic
   **feed and history** (Module 3) — done. See "App navigation" and "Match module".
3. **Posts, likes, comments** — done (text + photos since 2026-10-21). **Chat** (1:1 and groups,
   polling) — done; its tables are created by Prisma migration `3_app_redesign`.
   **Redis** — live match state, session cache, chat polling (see "Performance and Redis").
4. **Product focus (2026-10-14 pivot): racket sports first** — badminton, table tennis, pickleball,
   padel, tennis — plus **box cricket** (2026-10-31), with **friendly matches** and **tournaments**, on
   a sport-agnostic core (scoring plugins + generic match/event/segment model). Volleyball and
   football are kept but inactive. Plan: `docs/pivot/PLAN.md`; adding a sport: `ADDING_A_SPORT.md`.
   `docs/scoring-and-tournaments.md` (corporate organizations, medal tables) is post-MVP.
5. **App UI (2026-10-21): every screen rebuilt from the `ProjectX-UI/` designs** (read
   `ProjectX-UI/HANDOFF.md` first). See "App navigation" and "Design system".
6. Social Graph / Follow, Media, Notifications, Realtime, Teams, Events, Venues, Bookings,
   Communities, Search, Analytics — not started (`docs/database-design.md`)

### Ground rules

- The `ProjectX-UI/screens/*.dc.html` designs and supplied PostgreSQL schemas are the source of
  truth. Rebuild designs exactly (every button, including small ones like the coin toss).
- No secrets in Git (`.env*` is ignored; only `.env.example` is committed).
- Do not restructure the repo or implement future modules ahead of time.
- The database schema is managed with **Prisma migrations** (`backend/prisma/`, since 2026-10-14;
  latest `3_app_redesign`). The 46 original tables are recorded by `0_baseline`; never run `prisma migrate dev`/`reset` against
  `project_x`. See `backend/prisma/README.md`.

## How to run (local development)

### Backend (`backend/`)
```bash
cd backend
npm install
cp .env.example .env        # then fill in values (see "Environment variables")
npm run seed                # inserts missing reference data (the 6 sports in mst_sport); safe to re-run
npm run dev                 # http://localhost:4000, health check at GET /health
                            # API docs (Swagger UI): http://localhost:4000/docs, spec: /docs/openapi.json
npm test                    # Vitest + Supertest integration tests against the real DB (isolated schema)
npm run typecheck && npm run build
```

### Mobile app (`frontend/`), Android emulator
Prerequisites: Android Studio + SDK (`~/Android/Sdk`), an emulator (AVD) created and running,
and **JDK 17**. Do **not** build with Android Studio's bundled JBR (Java 25): the Android Gradle
plugin's CMake/prefab step treats Java 25's "restricted method" warning as an error, and the
`configureCMakeDebug` tasks fail. JDK 17 (Temurin) is installed at `~/.jdks/jdk-17.0.20.1+1`.
Suggested `~/.bashrc`:
```bash
export JAVA_HOME=$HOME/.jdks/jdk-17.0.20.1+1
export ANDROID_HOME=$HOME/Android/Sdk
export PATH=$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH
```
In Android Studio, set Settings → Build Tools → Gradle → Gradle JDK to the same JDK 17.
```bash
cd frontend
npm install
cp .env.example .env        # EXPO_PUBLIC_API_URL=http://10.0.2.2:4000 for the Android emulator
npm run android             # = expo run:android: builds the dev client, installs it, starts Metro
# next time, if native deps are unchanged: npx expo start --dev-client, then press "a"
npm test                    # Jest (jest-expo) + React Native Testing Library
npm run typecheck && npm run lint
npm run sync-engine         # after changing backend/src/engine/scoring (a test fails if out of date)
```
Typed routes (`expo-router` typed paths) are regenerated only while `expo start` runs: start Metro
once after adding a route, or typecheck reports the new path as invalid.
The app normally runs as a development build. **Expo Go** also works for quick testing on a phone
(`npx expo start --go`: `expo-dev-client` is installed, so without `--go` Metro serves the dev
client and Expo Go can't open it; scan the QR code, `EXPO_PUBLIC_API_URL` = the PC's LAN IP). The
App Store's Expo Go only runs the latest SDK, so keep the project on it for iPhone testing. Everything works except Google
Sign-In, which is a native module Expo Go lacks: `social/google.ts` loads it lazily and shows a
"not available" message instead of crashing. `android/` and `ios/` are generated (git-ignored); configure native behaviour
in `app.config.ts`, never by hand-editing those folders.

## Architecture conventions

### Backend
- `src/app.ts` builds the Express app from injected dependencies (pool, SMS provider, social
  verifiers). Tests use the same factory, with providers swapped for dev/test ones. `src/server.ts` wires up the real ones.
- `src/modules/<module>/`: `*.routes.ts` (paths, middleware order) → `*.controller.ts` (thin
  HTTP adapter) → `*.service.ts` (business rules, transactions) → `*.repository.ts` (SQL only).
  Validation schemas live in `*.validation.ts` (Zod) and run in the `validateBody` middleware.
- Repositories take a `Queryable` (pool or transaction client); services decide transaction scope
  with `withTransaction` (`src/database/pool.ts`).
- Response envelope: success `{ "success": true, "data": ... }`; failure
  `{ "success": false, "error": { "code", "message", "details"? } }`. Throw `AppError` for expected
  errors; anything else becomes a logged 500 `INTERNAL_ERROR` with no stack trace to the client.
- Database: the owner's `project_x` schema; changes go through Prisma migrations (see Ground rules).
  `src/database/pool.ts` raises Node's IPv4/IPv6 connect attempt timeout to 2 s, because the
  250 ms default made every connection to Neon (us-west-2) fail with ETIMEDOUT on slow links.
- Logging: pino. Request logs contain only method, path and status. Passwords, codes and tokens
  are redacted paths and must never be logged.

### Frontend
- Expo SDK 58 (React Native 0.88, React 19.3) + Expo Router. Route files in `src/app/` are one-line re-exports; screens live in
  `src/features/<feature>/screens/`, their parts in `features/<feature>/components/`, shared UI in
  `src/shared/ui/` (`Buttons`, `Controls`, `Inputs`, `Display`, `Header`, `Screen`, `Sheet`,
  `TabBar`, `Text`, `Icon`, `Chart`, `DragList`). `frontend/legacy-ui/` keeps the pre-2026-10-21
  screens for reference only (not built, not tested).
- `src/shared/api/client.ts` is the only place that calls `fetch`. It normalizes errors to
  `ApiError { status, code, message, details }` (`status 0` = network error), attaches tokens, and
  refreshes once on `ACCESS_TOKEN_EXPIRED`. Requests time out after 15 s unless they pass
  `timeoutMs` (match create / finish / retire / walkover / abandon use 90 s).
- Data loading: `useResource` (fetch + reload + error), `useSearch` (debounced search),
  `useOpened`, `useNow` / `useCountdown` in `shared/hooks/`.
- Lint uses the React Compiler rules: no ref writes or synchronous `setState` during render or in
  effects. Use the hooks above instead of hand-rolled effect state.
- `src/engine/scoring/` is a generated copy of the backend's scoring engine (`npm run sync-engine`);
  the score screen uses it to show a tapped point immediately.
- Feature API modules (e.g. `features/auth/api/auth.api.ts`) map 1:1 to backend endpoints.
- Global state: Zustand stores per feature (`features/auth/store/auth.store.ts`). Screens call
  store actions through `useSubmit` (`shared/hooks/useSubmit.ts`) for loading and error state.
- Theme: see "Design system" below. Components read colours via `useTheme()`; never hard-code
  colours in screens. Light / Dark / System is chosen in Settings (`theme.store.ts`).
- Config: `shared/config/env.ts` reads `EXPO_PUBLIC_*`. Those values are bundled into the app, so
  never put secrets there.

## Design system

From `ProjectX-UI/HANDOFF.md` (tokens table there). `shared/theme/colors.ts` holds both palettes
with the handoff's token names (`bg`, `surface`, `raised`, `line`, `fg`, `soft`, `muted`,
`primary`, `accentText`, `sideB`, …), so a screen can be checked against its design. Dark: `#0A0A0A`
background, `#E85D04` primary; light: white background, `#C2410C` primary. `LIVE` `#FF5468`,
`READY` `#4ADE80` and `GOLD` are the same in both themes. Each sport has its own colour (from
`backend/src/catalog/sports.ts`); text on sport fills is dark.
Fonts (`shared/theme/fonts.ts`, loaded in the root layout before the splash screen hides): since
design v2 (2026-11-20) **Barlow Condensed** 500/600/700 for titles, headings and every score / rating
number (`D`; old weights 800/900 render as 700) and **DM Sans** 400–700 for everything else (`T`).

**Design v2** (`Project X App Design.html`, 19 screens, branch `feat/design-v2`): light-first orange.
Its CSS variables are extra tokens in `colors.ts`: `card`, `track`, `accentSoft`, `hero` / `onHero` /
`heroMuted` / `heroChip` (the orange header block), `goodBg`, `badBg`, `live` / `liveBg` / `liveText`,
`info` / `infoBg`, `nav`; existing names (`bg`, `surface`, `line`, `fg`, `muted`, `primary`,
`accentText`, `good`, `bad`) took the v2 values. Tab bar: Home · Play (opens a new match) · Events
(tournaments) · Profile; Chats stays a tab route, opened from Home. **Rating component**
(`shared/rating/`): `RatingRing` (L, profile), `RatingBar` (M, cards), `RatingPill` (S: rising ▲,
falling ▼, placement "◇ Prov. n/3" dashed, "— Unrated"), `TierChip`, `ConfidenceBars`, `TierLadder`.
Tiers (same every sport): Rookie <1200, Bronze 1200–1399, Silver 1400–1549, Gold 1550–1699,
Platinum 1700–1849, Elite 1850+; everyone starts at 1500; under 3 rated matches = placement;
confidence low 3–4, medium 5–14, high 15+ rated. The rules live in `backend/src/engine/rating`
(`tierOf`, `confidenceOf`); `frontend/src/shared/rating/index.ts` mirrors them for screens that only
have a number.

**Tento brand** (since 2026-11-26, from `Tento Brand Kit.html`): the app is called **Tento** (by
Project X). Orange `#FF5A00` (`TENTO_ORANGE`, also `BRAND` and the dark-theme `primary`) and ink
`#0B0B0C` (`TENTO_INK`); the light theme keeps its deeper `#C2410C` primary so white button text
stays readable. `shared/ui/Brand.tsx`: `TentoMark` (the slanted T with the ball at its foot, SVG),
`AppIcon` (white T on an orange rounded square), `Wordmark` (TENTO in Kanit 800 italic, the O in
orange; `onBrand` for orange fills) and `Loader` (three slanted bars in a wave, one native-driver
loop; use it instead of `ActivityIndicator`, also inside `Button loading`). Kanit
(`@expo-google-fonts/kanit`, `BRAND_FONT`) is for the logo and tagline only. The rating is called
**Tento Rating** (`RATING_NAME` in `shared/rating`) wherever it is labelled. Store name `Tento`;
slug, URL scheme `projectx`, bundle IDs and storage keys are unchanged so installs, sign-in and
links keep working. Icons and splash images are generated from the mark (`assets/`, `public/`).
**Splash**: the native splash is the 120 pt app icon on `#0B0B0C` (both themes). `BrandSplash`
(`shared/ui/Splash.tsx`, rendered over the app by the root layout) starts on that same frame and
hides the native splash on its first layout, then plays a ~2 s intro (ball hop, icon lifts, TENTO
slides in, the "PLAY · COMPETE · CONNECT" band sweeps in), holds the finished logo 0.8 s and slowly
fades out (0.6 s) once the session is restored and fonts are in: ~3.4 s on a cold start. It shows a `Loader` if start-up is slow and skips the animation with Reduce
Motion. On web, `public/index.html`'s boot screen is the same first frame.

To unpack the design: it is a bundle (`__bundler/manifest`, base64 + gzip); each page is itself a
bundle whose `__bundler/template` holds the markup and a `DCLogic` class with the sample data.

## App navigation (Home, Tournaments, +, Chats, Profile)

Each design in `ProjectX-UI/screens/` has a route; `Main.dc.html` is the flow map. The root layout
switches between `(auth)` and `(app)` with `Stack.Protected` on the auth state. Right after sign-up
only the onboarding routes are reachable (`auth.store.onboarding`). The tab bar
(`shared/ui/TabBar.tsx`) has Home, Tournaments, a centre + (new match) and Chats, Profile.

| Route | Screen (`features/…/screens`) | Design |
| --- | --- | --- |
| `/welcome` | auth/WelcomeScreen | Welcome |
| `/signup` → `/signup-code` → `/signup-details` | auth/SignupPhoneScreen, CodeScreen, SignupDetailsScreen | SignupPhone, VerifyCode, SignupDetails |
| `/login`, `/login-code` | auth/LoginScreen, CodeScreen | Login (password or SMS code), VerifyCode |
| `/forgot-password`, `/settings/password` | auth/ForgotPasswordScreen | ForgotPassword |
| `/onboarding/sports`, `/onboarding/claim`, `/onboarding/details` | profile/PickSportsScreen, ClaimMatchesScreen, auth/SignupDetailsScreen | PickSports, ClaimMatches |
| `/` (Home tab) | feed/HomeScreen | Home (feed, live strip, bell with unread badge) |
| `/notifications` | notifications/NotificationsScreen | no design yet (likes, comments, new posts, follows) |
| `/post/new`, `/post/[id]` | feed/NewPostScreen, PostDetailScreen | NewPost (text, photo, attached match), PostDetail |
| `/chats` (tab), `/chat/[id]` | chat/ChatListScreen, ChatThreadScreen | ChatList, ChatThread (can send a match result) |
| `/profile` (tab), `/profile/edit`, `/profile/matches` | profile/ProfileScreen, EditProfileScreen, MatchHistoryScreen | Profile, EditProfile (photo, city), MatchHistory |
| `/user/[id]`, `/search` | profile/PlayerProfileScreen, SearchScreen | PlayerProfile (follow), Search |
| `/follows/[id]` | profile/FollowListScreen | no design yet (Instagram-style followers / following, remove follower) |
| `/settings` | profile/SettingsScreen | Settings (theme, devices, linked Google/Apple, sign out others) |
| `/match/new` → `/match/setup` → `/match/serve` | match/NewMatchSportScreen, NewMatchSetupScreen, ServeFirstScreen | NewMatchSport, NewMatchSetup (+ AddPlayer sheet), ServeFirst (coin toss) |
| `/match/[id]` | match/ScoreScreen | the six Score<Sport> designs as **one** screen driven by the plugin's `actions[]`; ScorerMenu and RetireSheet are sheets; MatchComplete is its finished state |
| `/match/[id]/watch`, `/match/[id]/result` | match/SpectatorScreen, MatchResultScreen | Spectator, MatchResult |
| `/match/enter`, `/match/[id]/confirm` | match/EnterResultScreen, ConfirmResultScreen | EnterResult, ConfirmResult |
| `/tournaments` (tab), `/tournaments/mine` | tournaments/TournamentListScreen, MyMatchesScreen | TournamentList, MyMatches |
| `/tournament/new`, `/tournament/[id]`, `/tournament/[id]/register` | CreateTournamentScreen, TournamentPageScreen, RegisterScreen | CreateTournament, TournamentPage, Register |
| `/tournament/[id]/manage`, `…/staff`, `…/courts`, `…/schedule`, `…/event/new` | OrgDashboardScreen, StaffCourtsScreen, CourtBoardScreen, ScheduleScreen, AddEventScreen | OrgDashboard, StaffCourts, CourtBoard, Schedule, AddEvent |
| `/event/[id]` (+ `/entries`, `/draw`, `/groups`, `/bracket`, `/podium`) | EventPageScreen, EntriesScreen, DrawScreen, GroupsScreen, BracketScreen, PodiumScreen | EventPage, Entries, DrawPreview, DrawGroups / GroupTable, BracketView, Podium |
| `/fixture/[id]`, `/fixture/[id]/result` | FixtureScreen, FixtureResultScreen | Fixture, EnterResult |

PublicMatch and PublicTournament are server-rendered pages (`backend/src/modules/public/public.pages.ts`, `/s/:token`, `/t/:slug`).

**Live scoring in the app** (`features/match/hooks/useLiveScoring.ts`): a tap is applied at once
with the local engine copy, queued, and sent in order with the match `version`. `STALE_MATCH`
reloads and resends the queue; codes like `MATCH_OVER` drop it. Finish / retire / walkover first wait
up to 60 s for the queue to send; if points are still unsent they show "Still saving the last
points" instead of acting on an old score. The Finish button reads "Finish match · saving points"
while the queue sends.

### Social, users and media APIs (since 2026-10-21, bearer token)
| Method & path | What |
| --- | --- |
| GET `/api/v1/users/search?q=`, GET `/users/:id`, GET `/users/:id/matches` | player search, public profile, match history |
| GET `/users/:id/followers`, GET `/users/:id/following` (`q`, `cursor`, `limit`), DELETE `/users/me/followers/:id` | follow lists (newest first, keyset cursor `<created_at>_<follow id>`, active + unblocked only, rows carry `isFollowing` / `followsMe`), remove a follower |
| PUT / DELETE `/api/v1/users/:id/follow` | follow / unfollow |
| POST `/api/v1/media` (base64 JSON, ≤ 3 MB, jpeg/png/webp checked by signature), GET `/media/:id` | photos stored in Postgres (`media_files`); the app resizes to ≤ 1600 px first (`shared/media/upload.ts`) |
| GET `/api/v1/players/claimable`, POST `/players/claim` (`playerIds?`) | guest matches with my verified phone; claimed explicitly |
| GET `/api/v1/matches/:id/details` | the match result screen's data |
| GET `/api/v1/tournaments/me/matches`, GET `/tournaments/:id/fixtures`, DELETE `/fixtures/:id/scorers/:userId` | My matches, schedule, scorer removal |

### Posts API (`/api/v1/posts`, bearer token)
| Method & path | Body / query | Success | Errors |
| --- | --- | --- | --- |
| POST `/` | `content` (1–2000, trimmed), `visibility` (`public` default / `followers`) | 201 `{post}` | 400 VALIDATION_ERROR |
| GET `/:id` | – | 200 `{post}` | 404 POST_NOT_FOUND (also when not visible to me) |
| DELETE `/:id` | – | 200 `{deleted: true}` (own written posts; match-result posts can't be deleted) | 404 |
| PUT / DELETE `/:id/like` | – | 200 `{likeCount, likedByMe}` (idempotent) | 404 |
| GET `/:id/comments` | `?limit=1..100` (50), `?cursor=<nextCursor>` | 200 `{comments: [{id, content, createdAt, author}], nextCursor}` oldest first | 404 |
| POST `/:id/comments` | `content` (1–1000) | 201 `{comment}` | 400, 404 |
| DELETE `/:id/comments/:commentId` | – | 200 `{deleted: true}` (comment's or post's author) | 404 COMMENT_NOT_FOUND |

`post` = feed post + `visibility`. Visible to me = mine, or public (NULL visibility counts as public),
or followers-only and I follow the author (accepted); never across a block; author active. Written
posts use `social_post.post_type_id` 802; visibility 1201 Public / 1202 Followers (seeded).
`social_post.match_id` is UNIQUE and stays the automatic result post; a written post attaches a
match through `attached_match_id` (since 2026-10-21) and up to 4 photos (`mediaIds`).

### Messages API (`/api/v1/conversations`, bearer token) — needs the messaging tables
| Method & path | Body / query | Success | Errors |
| --- | --- | --- | --- |
| GET `/` | – | 200 `{conversations}` (50 most recent) | – |
| GET `/unread` | – | 200 `{count}` (all conversations) | – |
| POST `/` | `userIds[]` (1–49), `title?` (required for 2+ players) | 201 `{conversation}`; one player = the pair's direct conversation (found or created) | 400 (self, blocked or inactive players) |
| GET `/:id` | – | 200 `{conversation}` | 404 CONVERSATION_NOT_FOUND (also when not a member) |
| POST `/:id/members` | `userIds[]` | 200 `{conversation}` (group admins; people who left rejoin) | 400 NOT_A_GROUP, 403 NOT_GROUP_ADMIN |
| POST `/:id/leave` | – | 200 (groups; the oldest member becomes admin if no admin is left) | 400 NOT_A_GROUP |
| GET `/:id/messages` | `?limit=1..100` (30), `?before=<id>` older page or `?after=<id>` newer (polling) | 200 `{messages}` in time order | 404 |
| POST `/:id/messages` | `content` (1–4000) | 201 `{message}`; also marks the conversation read for the sender | 403 CANNOT_MESSAGE (direct, blocked) |
| DELETE `/:id/messages/:messageId` | – | 200 (own; soft delete, shows "Message deleted") | 404 MESSAGE_NOT_FOUND |
| POST `/:id/read` | – | 200 (unread = others' messages after `last_read_at`, else after joining) | 404 |

`conversation` = `{id, type: direct|group, title, members: [{id, username, fullName}], isAdmin,
lastMessage, unreadCount, updatedAt}`; `message` = `{id, conversationId, sender, content (null when
deleted), createdAt, deleted}`. Polling cost: the cache holds each conversation's member ids (10 min,
cleared on add/leave) and newest message id (set on send, cleared on delete), so `?after=<newest>`
("anything new?") is answered from Redis without touching Postgres.

### Notifications API (`/api/v1/notifications`, bearer token) — needs migration `4_notifications`
| Method & path | Body / query | Success | Errors |
| --- | --- | --- | --- |
| GET `/` | `?limit=1..50` (30), `?cursor=<nextCursor>` | 200 `{notifications, unreadCount, nextCursor}` newest first | 400 VALIDATION_ERROR |
| GET `/unread` | – | 200 `{count}` (the bell's badge) | – |
| POST `/read` | – | 200 `{read: true}` (all of mine) | – |
| POST `/:id/read` | – | 200 `{read: true}` | 404 NOTIFICATION_NOT_FOUND (also someone else's) |

`notification` = `{id, type: like|comment|post|follow, title ("Asha liked your post"), message (the
comment or the post text, ≤ 140 chars), isRead, createdAt, actor: {id, username, fullName, photoUrl},
postId (null for follows)}`. Stored in the legacy `notification` table plus `actor_id` (migration 4);
`notification_type_id` is type_master category 14: 1401 Like, 1402 Comment, 1403 New post, 1404 Follow;
`reference_id` = the post. Written by `notificationsRepository` from the social and users routers:
like (once per person and post; unlike deletes it), comment, new written post (every accepted follower,
both visibilities), follow (once; unfollow deletes it). Never for your own actions or across a block.
Deleting a post deletes its notifications; the list and count also skip a missing post, a blocked pair
or an inactive actor. Match-result posts don't notify. In-app only: Home polls `/unread` every 30 s
while focused, and opening the screen marks all read. No push notifications yet.

### Profile, sports & feed API (all require `Authorization: Bearer`)
| Method & path | Body / query | Success |
| --- | --- | --- |
| GET `/api/v1/profile/me/sports/:sport/insights` (and `/api/v1/users/:id/sports/:sport/insights`) | sport slug | 200 `{insights}` (null before the user has a player row); 404 SPORT_NOT_FOUND (unknown / inactive), USER_NOT_FOUND |
| GET `/api/v1/sports` | – | 200 `{sports: [{id, code, name}]}` |
| GET `/api/v1/profile/me` | – | 200 `{profile}` |
| PATCH `/api/v1/profile/me` | `fullName?`, `bio?` (`""` clears) | 200 `{profile}` |
| PUT `/api/v1/profile/me/sports` | `sportIds[]` (≤ 6, unique), `primarySportId` (one of them; null only when empty) | 200 `{profile}`; 400 VALIDATION_ERROR (unknown sport, bad primary) |
| GET `/api/v1/profile/me/matches` | `?limit=1..50` (20) | 200 `{matches: [{matchId, sport, playedAt, outcome, otherPlayers, result}]}` |
| GET `/api/v1/feed` | `?limit=1..50` (20), `?cursor=<nextCursor>` | 200 `{posts: [...], nextCursor}` |
| GET `/api/v1/players` | `?q=` (2–50 chars), `?limit=1..20` (10) | 200 `{players: [{id, username, fullName}]}`: active users whose username starts with / name contains `q`; never me or blocked users; no contact details |

Feed and post responses: `match` = `{id, sport, format, durationSeconds, result: {summary,
winnerSide, sides: [{no, name, headline}], periodCount} | null}` (from `match_master`,
`mst_sport_format` and `match_result`); the app builds the activity title and stats row from it.
`match.tournament` = `{id, name, eventName, roundName, groupName} | null` (from `fixtures` ⋈ stage ⋈
event ⋈ tournament; `groupName` only for round-robin groups). The result post's author is the match
creator; when they aren't on a side (`authorSideIndex: null`, e.g. a tournament scorer) the card
says "A beat B", "Scored by <author>" and shows a trophy tag with the tournament, event and round.

Profile v2 adds `handedness` ("left" / "right" / null; PATCH takes it, null clears), `streak`
(`{kind: W|L, count}` across every sport, null after a draw), `titles` (knockout finals won) and per
sport `delta30` (change over 30 days); `GET /users/:id` returns the same three. `insights`
(`profile/profile.insights.ts`, pure `computeInsights` + `loadInsights`) = rating, ratedMatches,
provisional, placementsLeft, confidence, tier `{key, name, progress, next}`, delta30, peak,
percentile `{topPercent, city}` (placed players with active accounts, in the user's city when it has
≥ 5 of them, else everyone with ≥ 5, else null), trend per range `1M/3M/1Y` (rating at the range
start, then after each rated match; ≤ 30 points), record, stats (minor won %, avg minor margin,
deciding games/sets, comebacks, avg minutes, best streak, unit labels from the match summary),
vsStrength (opponents' average rating at match time ±50), singles / doubles split, last-10 form,
activity (finish times in the last 84 days; the app buckets them by local day), partner and rival
(most frequent, ties to the most recent). From the last 500 completed matches in that sport.

`profile` = `{ user, bio, sports: [{id, code, name, isPrimary, rating, matchesPlayed, matchesWon,
matchesLost, pointsScored, pointsConceded}], record: {played, won, lost}, followers, following }`.
Sport ids are strings (`mst_sport.id` is bigint). `outcome` ∈ won / lost / draw / in_progress.

Data: name/bio → `usr_user_profile`; sports → `usr_user_sport` (+ `usr_sport_rating` at 1000 and
`usr_sport_stats` at 0 created for new sports; kept when a sport is removed, as history); record =
sum of `usr_sport_stats`; history = `match_participant` ⋈ `match_master` ⋈ `match_result`; feed =
`social_post` by me or accepted follows, excluding blocks in either direction, keyset-paginated on
(`created_at`, `id`). Stats, ratings, matches and posts are written when a match result is saved (see "Match module").

Timestamps: many tables use `timestamp` without time zone (UTC values). `database/pool.ts` makes
pg read them as UTC; the Neon session time zone is GMT.

## Performance and Redis

**Why it was slow (measured 2026-09-29):** the API runs in India and Neon is in us-west-2 (Oregon):
~350 ms per query round trip. A scoring tap ran ~15 sequential queries (≈ 5 s), `GET /profile/me`
took ~3 s. Decided: move Neon to Singapore (ap-southeast-1, ~70 ms) and add Redis (Upstash, Mumbai).

**Redis (`REDIS_URL`, optional).** Without it everything still works, with in-memory stand-ins
(single server only) and scoring waits for Postgres.
- **Live matches** (`modules/matches/live/`): each live match's state (rules, sides, events,
  version, period start times) is kept under `live:match:<id>` / `live:version:<id>` (24 h). A
  scoring tap or undo = read state + one atomic Lua commit that checks the version, stores the new
  state and appends a job to `live:queue:<id>` (match id added to `live:pending`); the response is
  sent immediately. `LivePersister` then writes the jobs to Postgres in order, **up to 100 jobs per
  transaction** (`peekJobs` / `ackJobs`; a backlog from fast tapping catches up in one write),
  removing jobs only after commit; jobs are idempotent (by event `sequence`), failed writes retry
  every 3 s, and queues left from a crash are resumed at startup. Background writing is on with
  Redis, and **also in development without Redis** (in memory), so a far-away dev database doesn't
  slow every tap; production without Redis writes synchronously. Before finish / abandon, and
  before reloading a match from Postgres, the queue is flushed first. Match GETs, spectator polls
  and the live list's scores come from Redis. Ended matches are dropped from Redis.
- **Sessions** (`modules/auth/session-cache.ts`): the per-request "is this session active?" lookup
  is cached 60 s; sign-out, refresh-token reuse and password reset clear it immediately (a
  suspension takes effect within 60 s).
- **Chat polling**: see "Messages API".

## Match & tournament modules (racket-first core)

### Architecture
- **`backend/src/engine/`** — pure TypeScript, no DB/HTTP (a test enforces it):
  - `scoring/`: the `ScoringPlugin` interface (`types.ts`), `ScoringRegistry`, `replay()`, and the
    MVP plugins `rally` (badminton, table tennis, pickleball rally, volleyball), `side_out`
    (traditional pickleball, 0-0-2 start), `tennis` (tennis, padel: advantage/golden point, tiebreaks,
    match tiebreak), `overs` (box cricket: team totals, super over when tied; every rule and the
    players a side can be changed per match or event), `baskets` (basketball: first-to games with a
    time limit, or timed periods with overtime; fouls, foul-outs, timeouts, subs, per-player points
    and assists; `ScoreSummary.game` carries the play-by-play and box score). The racket plugins track
    the server on every point. `parked/` holds the football engine (not registered).
  - `tournament/`: formats registry (`knockout`, `round_robin`, `groups_knockout`), seeding with byes,
    advancement (walkover / no-show / retirement / double walkover, 3rd-place routing),
    standings with ordered tiebreakers.
  - `rating/`: `RatingSystem` interface; Elo K=32 now, Glicko-2 columns ready.
- **`backend/src/catalog/sports.ts`** — sports, formats, default rulesets (seeded by `npm run db:seed`).
- **Modules:** `sports`, `players` (guests, search, claim), `matches` (live scoring through the
  registry, Redis live store + persister, completion, confirmation), `tournaments`, `public`
  (share pages). They use Prisma Client on the shared `pg` pool; auth/feed/social/chat keep raw SQL.
- **No sport-specific branches outside the plugins.** The app draws the scoreboard and the scoring
  buttons from the plugin's `ScoreSummary` (`sides`, `segments`, `callout`, `actions`).

### How a match works
- `matches` snapshots `scoring_model` + `ruleset_config`, so later ruleset edits never change it.
- `match_events` is append-only (`payload` validated by the plugin). Scores are replayed from it;
  undo sets `voided_at` on the newest event. `match_segments` (+ scores) and `matches.summary` are
  projections rebuilt after every change.
- Requests carry `version` (409 `STALE_MATCH` if stale) and an optional `clientEventId` (a retry
  never counts twice). Scorers: the creator, `match_scorers`, the court's `court_scorers`, and the
  tournament's organizers.
- **Completion** (one transaction): status/result type, side outcomes, segments, records rebuilt
  (`player_sport_stats`, `team_stats`), ratings, the feed post, tournament advancement.
- **Ratings** move only when every participant is a registered player and the match was played or
  retired (never walkovers). Manually entered friendly results wait for a registered opponent's
  confirmation (`/confirm`); a dispute sets the match `disputed` and removes it from records.
- **Guests:** players without accounts (`players.user_id` null). Since 2026-10-21 a new user claims
  guest history explicitly: onboarding's ClaimMatches lists `GET /players/claimable` (guests with
  the user's verified phone) and `POST /players/claim` merges the chosen ones (60 s transaction:
  merging rebuilds stats).

### API (all `/api/v1`, bearer token unless noted)
| Area | Endpoints |
| --- | --- |
| Sports | `GET /sports` (active only, with formats + rulesets), `GET /sports/:slug` |
| Players | `GET /players?q=`, `GET /players/me`, `GET/POST /players/guests`, `POST /players/claim` |
| Matches | `POST /matches` (`{sport, format, rulesetId?, rulesOverride?, sides:[{name?, color?, players:[{userId}|{playerId}|{guest}, jerseyNumber?]}], manualScores?}`; `color` `#RRGGBB`, shirt numbers 0-99 unique per side), `GET /matches/live`, `GET /matches/pending-confirmations`, `GET /matches/:id`, `POST /matches/:id/events` (`{event, version, clientEventId?}`), `/undo`, `/complete`, `/retire`, `/walkover`, `/abandon`, `/confirm`, `/scorers` |
| Tournaments | `GET/POST /tournaments`, `GET/PATCH /tournaments/:id`, `POST /tournaments/:id/{staff,courts,events}`, `DELETE /tournaments/:id/staff/:userId/:role`, `POST /courts/:id/scorers` |
| Categories | `GET/PATCH /tournament-events/:id`, `POST /tournament-events/:id/entries`, `PUT /tournament-events/:id/seeds` (manual seeding before the draw: `{seeds:[{entryId,seed}]}` replaces every seed, others unseeded; 409 `ALREADY_DRAWN`), `POST /tournament-events/:id/pairings/swap` (organizer pairings after the draw: `{slots:[{fixtureId,slot},{fixtureId,slot}]}` swaps two knockout places, `{entries:[a,b]}` swaps two entries between groups; played/live matches never change; 409 `NOT_DRAWN`/`DRAW_LOCKED`/`EVENT_FINISHED`), `POST /tournament-events/:id/draw` (`{preview?, randomSeed?}`), `DELETE /tournament-events/:id/draw`, `PATCH /entries/:id` (approve, seed, withdraw, `name`, `players`), `DELETE /entries/:id` (entries that haven't played) |
| Fixtures | `GET /fixtures/mine`, `GET/PATCH /fixtures/:id` (court, time), `POST /fixtures/:id/start`, `/walkover`, `/result` |
| Public (no login) | `GET /public/matches/:shareToken`, `GET /public/tournaments/:slug`, `GET /public/tournament-events/:id`; pages `/s/:shareToken` (live scoreboard) and `/t/:slug` (brackets, fixtures, live scores, standings) |

### Changing a running draw (since 2026-11-20)
Organizers can add, remove, withdraw and edit entries after the draw, even while matches are being
played. Code: `engine/tournament/edit.ts` (pure) + `TournamentsService.placeLateEntry` / `takeOut`.
- **How it works:** a change edits the slot sources of unplayed fixtures, then `rebuild()` works the
  knockout out again from the sources plus the results that stand. If a played or live match would
  change, it's refused (409 `DRAW_LOCKED`), so history never moves.
- **Late entry, knockout:** takes a free round-1 bye if one is left (the weakest bye-holder plays
  it). Otherwise it gets a **play-in** (`round_name` "Play-in", round 0) against the weakest entry
  (highest seed, unseeded last) whose first match hasn't started, and the winner takes that slot.
  When every first-round match has started → 409 `DRAW_FULL`.
- **Late entry, round robin / groups:** joins the smallest group still playing (or `groupId`), with
  a match against every active member (per leg). Each match goes in the earliest round from the
  first unfinished one where neither side plays; extra rounds are added at the end. A finished group
  → 409 `GROUP_FINISHED`, group stage over → `GROUPS_FINISHED`.
- Organizers aren't held to `max_entries` after the draw; it rises with the approved count.
  Approving a pending sign-up after the draw places it the same way. Players can't sign up after the draw.
- **Remove** (`DELETE /entries/:id`, only if the entry has no match): its group matches go; in a
  knockout its line becomes a bye (the opponent moves on) and an unplayed play-in made for it
  disappears (the other entry gets the slot back). Played → 409 `ENTRY_HAS_MATCHES`.
- **Withdraw / disqualify** (`PATCH` status): results stay; unplayed group matches are `cancelled`;
  standings put withdrawn entries last (`withdrawn: true`, "WD" in the app), so the next best
  qualify; in a knockout it's a bye wherever it would go next. Its match live → 409 `MATCH_LIVE`.
  A withdrawn entry that was in the draw can't be approved back (409 `ENTRY_WAS_IN_DRAW`).
- **Edit** (`PATCH /entries/:id` `{players?, name?}`, organizers, any time): same player-count and
  "not in another entry" checks as adding. Matches already created keep their players; later ones use
  the new roster. `name: null` goes back to the players' names.
- Late entries into a finished event → 409 `EVENT_FINISHED`. Seeds stay fixed after the draw.
- App: Entries keeps the + button after the draw, a pencil on each entry (change players, remove or
  withdraw), a Withdrawn list; Bracket shows a "Play-ins" row above the tree.

### Known gaps / follow-ups
- Spectators poll (4 s app, 3-5 s public pages); WebSockets + Redis pub/sub are still to do.
- The result card is shared as text + link (no image yet: needs a native capture module).
- Scheduling is manual (court + time per fixture); no automatic scheduler or clash detection.
- Double elimination / Swiss: add a format in `engine/tournament/formats.ts` (no schema change).
- Legacy `match_*`, `mst_sport*`, `usr_sport_*`, `usr_user_sport` tables are frozen, not dropped.
- Basketball: the game and shot clocks run on the scorer's phone only (each play carries the
  reading); spectators see the clock at the last play. Only made baskets are recorded (no misses or
  rebounds), so the box score has no shooting percentages.

## Teams

Saved teams: a named group of players in **one sport** (a doubles pair, a basketball squad). A
person can be in any number of teams, in any sports, and in several teams in the same sport.
Tables `teams`, `team_members`, `team_stats` (since `1_core_schema`; no migration was needed).

- **API** `/api/v1/teams` (`backend/src/modules/teams/`): `GET /` (my teams, or `?userId=`, plus
  `&sport=<slug>`; sorted by name; nobody blocked either way sees the other's), `POST /`
  `{ sport, name, members? }` (creator = captain; members are `ParticipantInput`s: player, user or new
  guest), `GET /:id` (anyone signed in: members captains first, record, last 10 decided matches,
  `myRole`, `canManage`), `PATCH /:id` `{ name }`, `DELETE /:id`, `POST /:id/members` `{ members }`,
  `DELETE /:id/members/:playerId` (captain removes, or anyone leaves with their own player id;
  `team: null` once you're out), `PATCH /:id/members/:playerId` `{ role: 'captain' | 'player' }`.
- **Rules:** captains manage (403 `NOT_TEAM_CAPTAIN`); several captains allowed, never zero
  (409 `LAST_CAPTAIN`); guests can't be captains. Up to 30 players. Players already in the team are
  skipped; someone who left is re-added by reopening their row (`left_at` cleared, role player).
  Leaving keeps the row (`left_at`). The last captain leaving hands over to the registered member who
  joined first; with no registered member left the team is deleted. Deleting keeps matches: their
  `match_sides.team_id` / `tournament_entries.team_id` become NULL and side names stay.
- **Matches:** a side's `teamId` must exist and be the match's sport (400 `teamId`), same for
  tournament entries. `team_stats` is rebuilt with the match (played/won/lost on the team page).
- **App** (`frontend/src/features/teams/`): Profile has a Teams section (3 shown, See all →
  `/teams`), other players' profiles list their teams. `/teams` (sport filter chips when there are
  several sports), `/teams/new` (`?sport=` preselects), `/team/[id]` (record, players, recent
  matches; captains add, rename, delete, change roles, remove; members leave; "Play a match as this
  team" starts a draft with the team as side A in the smallest format that fits it).
  Match setup (and basketball Teams) has "Saved team" per side: `draft.pickTeam` fills the side
  (players a side, or 12 in basketball, skipping anyone on the other side; basketball also takes the
  name) and the create calls send `teamId` (+ `name` outside basketball). `confirmAction`
  (`shared/utils/confirm.ts`) uses `window.confirm` on the web, where `Alert.alert` does nothing.
- Not yet: notifications when someone adds you, team photos/colours, picking an opponent's team.

## Auth module

### Screens and flows
Designs: Welcome, SignupPhone, VerifyCode, SignupDetails, Login, ForgotPassword in `ProjectX-UI/screens/`.

| Route | Screen | Flow |
| --- | --- | --- |
| `/welcome` | WelcomeScreen | First signed-out screen: "Join for free" → `/signup`, "Log in" → `/login` |
| `/signup` | SignupPhoneScreen | Step 1: phone + username (live check via `GET /username-available`) → `POST /register/start` (SMS code) |
| `/signup-code` | CodeScreen | Step 2: 6-digit code → `POST /register/verify` → short-lived registration token |
| `/signup-details` | SignupDetailsScreen | Step 3: name, password, optional email + the token → `POST /register/complete`; then onboarding (pick sports, claim guest matches) |
| `/login` | LoginScreen | Username, email or phone + password → `POST /login`, or "use a code" → `/login-code` (`/phone/start`, `/phone/verify`); Google / Apple |
| `/forgot-password` | ForgotPasswordScreen | Identifier → code → new password (`/password/forgot`, `/password/reset`); also `/settings/password` when signed in |

Navigation is state-driven: the root layout uses `Stack.Protected` on `auth.store.status`, so
signing in or out switches stacks automatically, with no imperative redirects. The splash screen
stays up while `bootstrap()` restores the session and the fonts load.

### Auth API (`/api/v1/auth`)
All bodies are JSON. Phones must be E.164 (`+919876543210`); the app normalizes user input
using `EXPO_PUBLIC_DEFAULT_COUNTRY_CODE`; the backend splits them into calling code + national
number (libphonenumber-js). `identifier` = email (contains `@`), phone (only digits, `+`,
separators) or username (anything else). Usernames: 3–30 of `A-Z a-z 0-9 _ .`, at least one
letter, unique case-insensitively.
Passwords: 8–128 characters, at least one letter and one digit. Codes: 6 digits.

| Method & path | Body | Auth | Success | Notable errors |
| --- | --- | --- | --- | --- |
| POST `/register/start` | phone, username | – | 200 `{message}`; SMS sent | 400 VALIDATION_ERROR, 409 USERNAME_TAKEN / PHONE_TAKEN, 429 |
| POST `/register/verify` | phone, code | – | 200 registration token (short-lived; proves the phone) | 400 INVALID_CODE, 429 |
| POST `/register/complete` | token, username, fullName, password, email? | – | 201 `{user, tokens}` | 409 |
| GET `/username-available` | `?username=` | – | 200 availability | – |
| POST `/login` | identifier, password | – | 200 `{user, tokens}` | 401 INVALID_CREDENTIALS, 403 ACCOUNT_DISABLED, 429 |
| POST `/phone/start` | phone | – | 200 generic `{message}` (sent only if registered) | 429 |
| POST `/phone/verify` | phone, code | – | 200 `{user, tokens}` | 400 INVALID_CODE, 429 OTP_ATTEMPTS_EXCEEDED (5 wrong codes) |
| POST `/password/forgot` | identifier | – | 200 generic `{message}` (code sent to the account's phone) | 429 |
| POST `/password/reset` | identifier, code, newPassword | – | 200 `{message}`; **all sessions revoked** | 400 INVALID_CODE |
| POST `/google` | idToken | – | 200 `{user, tokens}` (existing accounts only, matched by verified email) | 401 INVALID_SOCIAL_TOKEN, 400 EMAIL_NOT_VERIFIED, 404 ACCOUNT_NOT_FOUND, 503 PROVIDER_NOT_CONFIGURED |
| POST `/apple` | identityToken, fullName? (ignored) | – | 200 `{user, tokens}` | same as Google |
| POST `/refresh` | refreshToken | – | 200 `{user, tokens}` (token rotated) | 401 INVALID_REFRESH_TOKEN |
| POST `/logout` | refreshToken | – | 204 (idempotent) | – |
| GET `/me` | – | Bearer | 200 `{user}` | 401 AUTH_REQUIRED / INVALID_ACCESS_TOKEN / ACCESS_TOKEN_EXPIRED / SESSION_REVOKED |
| GET `/sessions`, POST `/sessions/sign-out-others` | – | Bearer | signed-in devices (`auth_session.device_name`, sent by the app via `expo-device`) | – |
| GET `/identities`, POST `/identities/google` / `/apple`, DELETE `/identities/:provider` | idToken / identityToken | Bearer | linked sign-in providers (`auth_identity`) | 409 IDENTITY_IN_USE |

`user` = `{ id, username, fullName, email, phone, emailVerified, phoneVerified, createdAt }`
(`fullName` = `usr_user_profile.display_name`; `phone` is E.164).
`tokens` = `{ accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt }`.

### Database (owner's schema, Neon database `project_x`)
Tables the auth module uses:
- `usr_user`: `username` (unique on `lower(username)`), `phone_country_code` + `phone_number`
  (unique pair), `email` (unique, stored lowercase), `password_hash` (argon2id), `status`,
  `is_phone_verified` (set at sign-up / OTP login), `is_email_verified` (set by Google/Apple),
  `last_login_at`.
- `usr_user_profile`: one row per user, created at sign-up; `display_name` = full name.
- `auth_session`: one row per signed-in device. `refresh_token_hash` = hex SHA-256 of the
  secret; `expires_at`, `last_used_at`, `revoked_at`, `user_agent`, `ip_address`.
- `auth_otp`: SMS codes. `otp_hash` = HMAC-SHA256 (keyed by `JWT_ACCESS_SECRET`) of
  purpose + phone + code; valid 10 min; sending a new code expires older ones for the same phone
  and purpose; each check increments `attempt_count`, and at `max_attempts` (5) the code is locked.
- `auth_login_log`: every login attempt (success and failure, with `failure_reason`) and logout.
- `auth_password_history`: a row for every password set (sign-up, reset).

Not used yet: `auth_device` (the app sends no device identifier yet), `auth_password_reset`
(reset uses an SMS code in `auth_otp`), `auth_account_verification` (no email verification yet),
`usr_role` / `usr_user_role`.

### Status codes
`type_master` has no rows yet, so the auth module defines these values in
`backend/src/modules/auth/auth.types.ts`. If `type_master` gets seeded with different values,
update that file to match.

| Column | Values |
| --- | --- |
| `usr_user.status` | 1 active, 2 suspended, 3 deleted |
| `auth_otp.purpose` | 1 registration, 2 phone login, 3 password reset |
| `auth_login_log.login_method` | 1 password, 2 OTP, 3 Google, 4 Apple |
| `auth_login_log.action` | 1 login, 2 logout |
| `auth_login_log.status` | 1 success, 2 failed |
| `usr_user_follow.status_id` (in `profile.types.ts`) | 1 accepted, 2 pending |

### Security model
- Access token: HS256 JWT (`sub` = user id, `sid` = session id), 15 min by default. Every
  authenticated request also checks that the session is live and the user is active: one
  primary-key lookup, which makes logout and suspension take effect immediately.
- Refresh token: `<session id>.<256-bit random secret>`, rotated on every refresh, sliding
  30-day expiry. Presenting an already-rotated secret revokes the session (theft detection). The
  app therefore runs refreshes single-flight.
- The app keeps tokens only in `expo-secure-store` (Keychain / Keystore,
  `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), never in AsyncStorage, and keeps them out of React state.
- Login returns a single INVALID_CREDENTIALS error for a wrong password or an unknown account, and
  unknown accounts run a dummy argon2 verify to equalize timing. `phone/start` and `password/forgot`
  answer 404 `NO_ACCOUNT` / 403 `ACCOUNT_DISABLED` instead of a silent "if an account exists": sign-up
  already reveals a taken phone (409), so the generic reply hid nothing and left people waiting for a
  text that never came. The per-IP / per-identifier send limits below cap probing.
- Rate limits (in-memory, per process): 300 requests / 15 min per IP on all auth routes;
  sending codes: 20/h per IP and 5/h per phone or identifier; checking codes: 10 / 15 min per
  target; login: 10 / 15 min per identifier. Each code also allows at most 5 checks (`auth_otp.max_attempts`).
- Social sign-in only signs in an **existing** account: one that linked the provider in Settings
  (`auth_identity`, since 2026-10-21) or whose email the provider asserts as verified. `usr_user`
  requires a username, phone and password, so Google/Apple cannot create accounts.

### Environment variables
Backend (`backend/.env`, template `backend/.env.example`): `NODE_ENV`, `PORT`, `LOG_LEVEL`,
`TRUST_PROXY`, `CORS_ORIGINS`, `DATABASE_URL` (Neon pooled), `DATABASE_URL_DIRECT` (Neon direct:
tests), `DB_POOL_MAX`, `JWT_ACCESS_SECRET` (≥ 32 chars), `ACCESS_TOKEN_TTL_SECONDS`,
`REFRESH_TOKEN_TTL_DAYS`, `SMS_PROVIDER` (`twilio` | `dev`), `TWILIO_ACCOUNT_SID`,
`TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `DEV_OTP_CODE`, `GOOGLE_CLIENT_IDS`,
`APPLE_BUNDLE_IDS`, `API_DOCS` (`true`/`false`; unset = Swagger UI on outside production), `KEEP_ALIVE_URL` (default: Render's `RENDER_EXTERNAL_URL`), `KEEP_ALIVE_HOURS_IST` (default `6-24`, or `off`). Validated at start-up by `src/config/env.ts`; the server refuses to start if
any is invalid. `SMS_PROVIDER=dev` (every code is `DEV_OTP_CODE`, sends nothing) is rejected in production.

Frontend (`frontend/.env`, template `frontend/.env.example`): `EXPO_PUBLIC_API_URL`,
`EXPO_PUBLIC_DEFAULT_COUNTRY_CODE`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`,
`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, and the build-time-only `GOOGLE_IOS_URL_SCHEME`.

### Setting up external providers
- **Twilio (SMS):** buy or use a Twilio phone number, then set `SMS_PROVIDER=twilio`,
  `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER` (that number, E.164). The
  backend generates the codes; Twilio only delivers the text. Trial accounts can only text verified numbers.
- **Google:** in Google Cloud, create OAuth clients for Web, Android (package `com.projectx.app` +
  the debug keystore SHA-1 from `cd android && ./gradlew signingReport` after the first build) and
  iOS. Put the **Web** client ID in the backend's `GOOGLE_CLIENT_IDS` and the app's
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
- **Apple (iOS only):** enable "Sign in with Apple" for bundle id `com.projectx.app` and set
  `APPLE_BUNDLE_IDS=com.projectx.app`. Needs a Mac/EAS build and a paid Apple developer account.

### Known gaps / follow-ups
- Rate limiting is in-memory: move it to Redis before running more than one API instance.
- No cleanup job for expired/revoked `auth_session` and `auth_otp` rows yet (belongs with the
  Redis/background-jobs module). Neither table has an index on `user_id` / phone yet; worth
  adding as the user count grows.
- Email is collected but never verified (no email provider yet). `emailVerified` stays false
  unless Google/Apple verified it.
- Google/Apple sign-in only works for existing accounts (linked in Settings, or the same verified email).
- Backend API tests (`src/modules/auth/__tests__/`) still target the old schema and do not run:
  the test harness must be rewritten to build an isolated copy of the `project_x` tables.

## Changelog

### 2026-12-03: Organizer pairings: choose who plays whom, any time (main `b8c3465`)
- Why: organizers wanted to decide who plays whom themselves and keep changing it during the tournament.
- Engine: `swapSlots` in `engine/tournament/edit.ts` swaps what fills two knockout places (entry, bye,
  group qualifier, or winner/loser of an earlier match), re-points the feeding match's `next`/`loserNext`
  and runs `rebuild`. A winner only moves to a later round than the match it comes from; anything that
  would change a live or played match is refused. Tests in `edit.test.ts`.
- Backend: `POST /tournament-events/:id/pairings/swap` (`swapPairingSchema`, `TournamentsService.swapPairing`).
  `slots`: knockout swap (also re-pairs semi-finals after quarter-finals, moves an entry into a bye).
  `entries`: swap two approved entries between groups before either has played a group match
  (group membership and their unplayed group fixtures). Locks the event's fixtures like `startFixture`.
  Organizer only. `FixtureView.slotKinds` tells the app where each side comes from. In OpenAPI.
  Tests: `tournaments/__tests__/pairings.api.test.ts`.
- Frontend: new `event/[id]/pairings` (`PairingsScreen`), opened from the saved Draw screen ("Pairings ·
  who plays whom"). Tap a player or "Winner of …" place, then the place to swap with (valid targets are
  dashed); groups: tap players in two groups. Started/finished matches are greyed with a lock.
  Helpers `features/tournaments/pairings.ts`, tested in `pairings.test.ts`.
- Released: full backend suite green (320 tests), fast-forwarded into `main` and pushed (Render
  redeployed: production OpenAPI lists `pairings/swap`); `npm run web:deploy` run,
  https://radsadi26-project-x.expo.app updated. No migration needed. Android app not rebuilt.

### 2026-12-02: Manual seeding when making a draw (main `742ab41`)
- Why: organizers wanted to pick seeds themselves before making the draw.
- Backend: `PUT /tournament-events/:id/seeds` (`setSeedsSchema`, `TournamentsService.setSeeds`) sets
  every seed in one transaction, so seeds can be swapped without breaking the one-seed-per-number rule.
  Only approved entries in the same category; organizer only; refused once the draw is made. In OpenAPI.
  Tests: `tournaments/__tests__/seeding.api.test.ts`.
- Frontend: before the draw, DrawScreen shows a "Seeding" row that opens `components/SeedingSheet.tsx`:
  tap players to seed them in order, drag to reorder, × to unseed, "Top N by rating" chips (the usual
  count is marked), Clear. After saving, the preview is rebuilt with the same draw code. Helpers live
  in `features/tournaments/seeding.ts`, tested in `seeding.test.ts`.
- Released: fast-forwarded into `main` and pushed (Render redeployed the API; the seeds endpoint
  answers in production); `npm run web:deploy` run, https://radsadi26-project-x.expo.app updated.
  No migration needed. Android app not rebuilt.

### 2026-11-26: Tento brand, animated splash, loader, Tento Rating (main `b3605e1`)
- Why: the app is now **Tento** (brand kit `Tento Brand Kit.html`).
- Frontend: new `shared/ui/Brand.tsx` (mark, app icon, wordmark, `Loader`) and `shared/ui/Splash.tsx`
  (animated splash; root layout renders it over the app and no longer shows its own web loading
  screen). Every `ActivityIndicator` is now `Loader`. `Wordmark` moved from `Text.tsx` to `Brand.tsx`
  (TENTO instead of PROJECT X); the result card shows it. Brand orange `#FF5A00` (`BRAND`, dark
  `primary`). User-facing "ProjectX" → "Tento" (share texts, guest prompt, network error, Home
  fallback). Rating labels → "Tento Rating" (`RATING_NAME`). New dependency
  `@expo-google-fonts/kanit`. All icons regenerated; `app.config.ts` name `Tento`, splash on `#0B0B0C`
  in both themes, Android adaptive icon on orange; PWA manifest / index.html renamed. Tests:
  `shared/ui/Splash.test.tsx` (wordmark, loader, splash timing, Reduce Motion, unmount).
- Backend: SMS code text, "identity in use" error, Swagger title and the public share pages say Tento
  (TENTO wordmark in Kanit, orange `#FF5A00` in dark mode).
- Not changed on purpose: bundle IDs, slug, URL scheme, storage keys, API paths, the `projectx`
  database. The native splash only shows the new image after a new native build (EAS); web and the
  JS splash update on the next export.
- Released: fast-forwarded into `main` and pushed (Render redeployed the API: Swagger says "Tento
  API"); `npm run web:deploy` run, https://radsadi26-project-x.expo.app serves Tento; EAS Android
  `preview` build (versionCode 5, commit `b3605e1`, so the faster splash) finished: build `3d28d283-b6ca-4b52-a8dc-b91755fc3ac1`. Web has the slower splash from `669a007`.

### 2026-11-20: Design v2 started; rating scale 1500; profile v2 (branch `feat/design-v2`)
- Why: new design (`Project X App Design.html`, 19 screens) with a per-sport rating system and an
  enhanced profile. User decisions: tabs as designed (Chats from Home, feed under Recent results on
  Home), ratings move +500 to the 1500 scale, theme keeps following the phone.
- Design system: Barlow Condensed + DM Sans (`@expo-google-fonts/barlow-condensed`, `dm-sans`), v2
  colour tokens, tab bar Home / Play / Events / Profile, new icons (`play`, `gear`, `upload`, `swap`).
- Ratings: migration `6_rating_scale_1500` adds 500 to every `player_ratings.rating` and
  `player_rating_history` row and sets the default to 1500; `DEFAULT_RATING` = 1500, `PLACEMENT_MATCHES`
  = 3, `TIERS`, `tierOf`, `confidenceOf` in `engine/rating`; tournament seeding and the legacy backfill
  use the new scale. **Run `npm run db:deploy` on the hosted database before deploying this backend.**
- Profile: migration `7_profile_handedness` (`usr_user_profile.handedness`); insights endpoint (see
  "Profile, sports & feed API"); app profile tab and player page rebuilt (`components/ProfileV2.tsx`:
  hero, ratings by sport, rating card with trend, performance, opponent strength, singles/doubles,
  form, 12-week activity, partner & rival); Edit profile has "Playing hand".
- Tests: `engine/rating` scale/tier/confidence, `profile.insights.test.ts` (pure, 17),
  `profile/__tests__/insights.api.test.ts` (HTTP, 6), app `features/profile/insights.test.ts` (11).
- Test harness: the throwaway pools now ignore idle-connection errors (Neon resets idle clients;
  it surfaced as an unhandled ECONNRESET in long files).
- Home (`feed/screens/HomeScreen.tsx`, `components/HomeBits.tsx`, wording in `feed/home.ts`):
  greeting + name, Chats and bell (with badge) buttons, "Start a friendly match" hero with a chip per
  active sport (opens setup on it), confirm-a-result card, Live now (up to 3 full-width cards), Your
  tournaments (`tournaments?filter=mine` not finished, with my next fixture from
  `tournaments/me/matches`: "You play QF at 7:30 PM"), Recent results (+/− rating pill), then Feed
  (search and new post) and the posts. Chats screen has a back button to Home.
- Friendly match in two steps. Step 1 (`/match/new`, `NewMatchSportScreen`): sport cards (2 a row,
  short line from `sportCardLine`), Singles / Doubles (Padel doubles only), scoring rules as radio
  rows + "Change a rule", "Already played? Enter a result"; `?sport=` preselects (Home chips, profile
  CTA), `?with=` still puts a player on side B. Step 2 (`/match/setup`): Team A / Team B player rows
  (rating in the sport from search results, mine from the profile; guests show a masked phone and
  "can claim later"), one search box for the next open side, quick-add chips for recent guests,
  saved team per side, First serve Team A / Team B / Coin toss (plus "X serves instead" in doubles),
  "Share live scoreboard link" (on: the share sheet opens with the `/s/<token>` link once the match
  starts), Start scoring creates the match. Cricket still goes on to "Who bats first?", basketball to
  its own setup; Rematch still opens the serve screen. Pieces in `match/components/SetupBits.tsx`.
- Match result (`components/ResultCard.tsx`, wording in `match/result.ts`; basketball keeps its box
  score): "Match complete · 42 min", orange card (sport · format · friendly/tournament, "Won/Lost
  2 – 1" from my side or "X & Y won" for a spectator, games per side, best point run from the
  `rally_won` events, points won, my rating change), Rating changes for every player (winners first;
  guests "Unrated until claimed"; a line says why nothing moved: awaiting confirmation, walkover,
  abandoned, or a guest played), an "Invite <guest> to claim this match" card per guest (share
  sheet with the match link), Rematch and Share result card. **Rule kept:** a match with any guest
  still rates nobody (the design shows the others rated); changing that is a product decision.
- Live scoring for racket sports (`components/ScoringV2.tsx`, wording in `match/scoring-v2.ts`):
  header (‹, "Badminton · Singles", rules, LIVE · rallies so far, share-link button), game chips
  ("G1 21-17", "G2 now"; side-out adds "Point Team A"), side-out "CALL THE SCORE" orange block with
  the server line, tennis/padel sets table with orange point boxes, a lavender banner for match / set
  / game point, deuce, "Advantage X", "20-all" and "Tiebreak · first to 7, win by 2", then two side
  cards (serving side tinted with an orange border; pill "SERVE · RIGHT", "SERVE · 1 OF 2",
  "SERVING · 2", "RECEIVING", tennis "Serving/Receiving"; the line at the bottom says what a tap does:
  "Tap to add a point", "Rally won → side out", or the engine's preview). Footer: Undo · Swap ends
  (flips the cards, local only) · ⋯ (match menu: scorer, retire, walkover, abandon). Cricket and
  basketball keep their boards. Old `SideButton`/`SegmentChips`/`servePill` removed.
- Live scoreboard. Share page `/s/<token>` (`public/public.pages.ts`, v2 tokens with a dark-mode
  media query, Barlow Condensed + DM Sans): PROJECT X + LIVE/FINAL pill, kicker (tournament · event ·
  round, or sport · format · Friendly), "Court 2 · Started 7:32 PM · Game 2", orange card per side
  (serving dot, finished games small, current score big), a momentum line (rally scoring: the game
  in play, else the last 40 rallies) with best run, rallies played and duration, "Latest points"
  (last 3 rallies; rally scoring shows the score after each), "See the full draw" for tournament
  matches, Copy link / WhatsApp. The helpers live in `public/public.score.ts` (unit-tested) and are
  inlined into page.js with `Function.toString()`, so they must stay self-contained. No viewer count
  (not tracked). In the app, the watch screen's score card uses the same orange layout.
- Tournament events (`tournaments/components/TournamentV2.tsx`): orange `EventHeader` (tournament
  name, "Badminton · Men's Singles · 13 players · Knockout", share the `/t/<slug>` page, tabs on the
  orange: Matches · Draw · Groups · Entries) on the event, bracket, groups and entries screens.
  Fixture card: "QF2 · Court 3" (`rounds.ts` `roundCode`), seeds as [n], FINAL in green, start time,
  live card tinted with an orange border and a LIVE pill. Draw: round chips ("R16 · 8 done", "QF ·
  1 live", "SF · Sat"; `roundSub`), opens on the round in play, that round as a list, "Bracket view"
  for the tree. Groups: group chips ("Complete", "3-way tie", "2 left"; `groups.ts`), qualifiers
  tinted with "Qualified", "Out on tiebreak" for the one level with the last qualifier, the tie
  explained in a lavender callout, group matches, then the qualifying and tiebreak rules.
- Court control (`CourtBoardScreen`): orange header (courts, events running, time; Schedule
  button), a card per court with a status pill (LIVE · G2 14–11 / Starting 7:30 PM / Next · 8:15 PM
  / Free), event · round, the matchup, its scorer, and one action (Open score, Start match, Assign
  scorer, Open match, Assign match). The design's Walkover / Retired / No-show row and "Call
  players" are not built (no fixture picker / player notification yet).
- Create tournament (`CreateTournamentScreen`, `tournaments/setup.ts`): one screen. Single sport:
  name, Sport and Category selects ("Men's Singles", "Mixed Doubles", ... from the sport's formats),
  Knockout / Round robin / Groups → Knockout cards, an Entries stepper with "16-draw · 3 byes · 15
  matches", chips for seeding, rules and "date · venue · visibility" (a When and where sheet). "Make
  it multi-sport" (or `?multi=1`) switches to a list of categories across sports: sport chips, "+ Add
  Tennis · Men's Singles", rows grouped by sport (tap to edit, × to remove). Creating makes the
  tournament and every category, opens entries on each, opens the tournament, then goes to Manage.
- Tournament hub (`TournamentPageScreen`, `hub.ts`): orange header (date · sports · categories ·
  courts, share), event progress "23 of 61 matches" once drawn, Manage / Court control for staff,
  sport filter chips, a card per category with a status badge (LIVE, In progress, Up next, Done,
  Entries open, Full) and line ("QF · 1 live on Court 2", "Group stage · 2 matches left", "R16 starts
  2:00 PM · Table 1", "12/16 entries"). Department standings are not built (no departments in the
  data model).
- Public tournament page (`/t/<slug>`, public.pages.ts): brand row with Draws / Schedule / Get the
  app, orange hero (multi-sport kicker, name, date · venue · courts · players, tiles: categories,
  matches played, live right now, players), Live now cards, a draw per category (chips), Up next with
  times, "Run your own tournament free" link.
- Consistency pass (shared primitives, so every screen follows): one brand orange for every sport
  (the API's `accentColor` is mapped to it in `shared/api/client.ts`, per-sport text tokens and
  `SPORT_COLORS` are the accent; `textOn()` picks text on a fill); display text is sentence case (`D`
  ignores `upper`); back/close are bare chevrons, other icon buttons outlined circles; outline and
  surface buttons are white cards with a hairline; badges are pills (LIVE pill with a red dot); the
  segmented control's picked option is a white card; steppers are outlined squares; live is red
  (`LIVE`), READY a soft green; hard-coded reds/greens replaced by `bad`/`badBg`/`good`/`goodBg`.
  Basketball team kit colours and the court art keep their own colours.
  Cards are white (`colors.card`) with a hairline everywhere; grey `surface` is for inputs, trays and
  panels. Organizer dashboard event rows no longer nest the action button inside the row's button.
  The Events tab screen is titled "Events".
- 2026-11-21 fixes after testing: the profile photo opens full size again when tapped (own and other
  players' profiles; the v2 header had dropped `ExpandableAvatar`). New "Overall rating" card above
  Ratings by sport (`overallRating` in `shared/rating`): each sport's rating weighted by its rated
  matches, only sports past placement (provisional if none are), with tier and "Across 2 sports, 40
  rated matches". Search players is in the Home header (search · chats · bell); search results show
  "Badminton 1642" instead of colour dots, white tournament cards.
- Overall rating card has an ⓘ button: a sheet with the tier ladder (Rookie below 1200 … Elite 1850+,
  the player's tier highlighted: "You · 1563" on your profile, "Overall · 1620" on others) and how
  the overall and placement work. The profile bio now sits in the orange header under the name (3
  lines max) on both profiles; "Edit profile" is a button in the header of your own profile.
- Friendly step 1: tapping a sport glides the screen down to Format / Scoring rules (not on first
  open, not for basketball), and a line above "Next: add players" always shows the pick ("Table
  Tennis · Singles · Best of 5 · 11 points") with "Change", which scrolls to the options. `Screen`
  takes `scrollRef` / `onScroll` / `onViewportHeight`.
- Live scoring for racket sports is back to the pre-v2 layout (user's call: the v2 board had no
  Side out button): `ScoreScreen` / `Scoreboard` restored from before `30a57ff`, so pickleball shows
  "+ Point" on the serving side, "Side out" on the receiving side, the "3 · 2 · 2" call and server
  number; rally sports show "+ Point" on both sides. `ScoringV2.tsx` / `scoring-v2.ts` removed. It
  keeps the v2 colours (one orange accent; white cards).
- Starting a friendly no longer pops the share sheet over the scoring screen (and the "Share live
  scoreboard link" switch is gone); the link is shared from ⋯ → Share live link while scoring, and
  step 2 says so.
- Enter a result (racket sports): the score grid no longer overflows on the web (`NumberBox` gets
  `minWidth: 0`; row labels don't wrap), so both teams' columns fit. The sport row is a white card
  with the sport icon. With players missing, the main button is "Add players" (opens Who's playing in
  result mode) instead of a disabled Send.
- Who's playing? is back to the pre-v2 flow (user's call): no inline First serve / coin toss; the
  button is "Next: who serves first", which opens the court screen (`ServeFirstScreen`: tap a side on
  the court or toss a coin, pick the first server in doubles, Start match). Cricket still says "Next:
  who bats first".
- Sign-up landing fixed: after "account created" the app jumped to `/search` (the guard dropped the
  auth screens and Expo Router fell back to some other app route), skipping onboarding, with no way
  back. Now the `(auth)` guard has `redirectTo="/"`, the tabs guard `redirectTo="/onboarding/sports"`
  while onboarding, and the onboarding guard `redirectTo="/"`: new account → What do you play? →
  Home, and Back can't return to the auth or onboarding screens. Log-in still lands on Home, sign-out
  on Welcome.


### 2026-11-21: Design v2 published (main `f7c3881`)
- Migrations `6_rating_scale_1500` and `7_profile_handedness` applied to the hosted Neon database
  (27 player ratings, now averaging 1500; new ratings default to 1500).
- `feat/design-v2` fast-forwarded into `main` and pushed; Render auto-deployed the API (checked: the
  new public page script is served, `/health` 200).
- `npm run web:deploy` run: https://radsadi26-project-x.expo.app serves design v2.
- Backend tests that hung on a dropped database connection re-run green (flows + public: 26/26).
- Later the same day: tier info sheet and bio-under-name (`dd7b3db`) merged to `main` and the web app
  redeployed (checked: the live bundle has the new sheet).
- Later again: racket scoring back to the pre-v2 board, no share sheet on start, sport-step
  auto-scroll, Enter-a-result fixes (`035422c`) merged and the web app redeployed. The production URL
  took a few minutes to switch to the new build after "Promoted deployment to production"; check the
  `entry-<hash>.js` in its HTML against the deployment URL before calling it live.

### 2026-11-20: PWA merged to `main` and web app redeployed (merge `e70aec8`)
- `feat/pwa-web-app` merged into `main` (branch `chore/merge-pwa`, fast-forwarded and pushed).
- `npm run web:deploy` run: https://radsadi26-project-x.expo.app now serves teams, draw changes
  and the feed fixes (it had been on the 2026-11-11 build). Redeploy by hand after every merge;
  nothing deploys the web app automatically.
- Checks before pushing: frontend typecheck, lint (0 errors) and jest (101 passed); backend
  typecheck and vitest (269 passed, 20 files, but took 44 min against remote Neon).
- Backend tests hung with no output on this machine: Node tried Neon over IPv6, which times out
  here. Workaround: `NODE_OPTIONS='--dns-result-order=ipv4first --no-network-family-autoselection' npm test`.

### 2026-11-20: Tournament matches in the feed; Home tab scrolls to top (commit `371399d`, branch `feat/teams`)
- Bug: a tournament match's result post read "<scorer> played pickleball", because the post is
  written under the match creator (the scorer), who isn't on either side.
- Backend: feed / post responses carry `match.tournament` (`feed.repository.ts` POST_COLUMNS).
- App: `PostCards.tsx` shows "A beat B" (or "drew with") when the author didn't play, "Scored by
  <author>" in the meta line and a trophy tag "Tournament · Event · Round/Group"; same on the post page.
- App: tapping Home while on Home scrolls the feed to the top (`useScrollToTop` in HomeScreen).
- Tests: `feed/__tests__/feed-tournament.api.test.ts` (3).

### 2026-11-20: Change a tournament draw while it runs (commit `3c9aefe`, branch `feat/teams`)
- Why: once a draw was made, an organizer couldn't add the 2 teams that turned up late, or remove
  or edit an entry. See "Changing a running draw" above.
- Backend: `engine/tournament/edit.ts` (`rebuild`, `addLateEntry`, `removeFromBracket`,
  `groupFixturesFor`); `TournamentsService` adds late entries after the draw, `DELETE /entries/:id`,
  `PATCH /entries/:id` takes `players` / `name` and changes the draw on approve / withdraw;
  `onMatchDecided` shares the new `commitNodes` (fills groups, rebuilds the knockout when needed,
  stage / event status); group standings put withdrawn entries last; event entries carry `hasMatches`.
- App: EntriesScreen (late entries, pencil sheet: change players, remove / withdraw, Withdrawn list),
  BracketScreen (Play-ins row), GroupsScreen (WD, no Q for withdrawn).
- Tests: `engine/tournament/edit.test.ts` (16) and `tournaments/__tests__/draw-changes.api.test.ts` (10).

### 2026-11-15: Teams in any sport (commit `1dbc0c1`, branch `feat/teams`, pushed; PR not opened yet)
- See "Teams" above. Backend `modules/teams` (service, routes), `teamId` checked when creating
  matches and tournament entries. App: Teams list, new team, team page, Teams on both profiles,
  "Saved team" in match setup and basketball Teams.
- Tests: `teams/__tests__/teams.api.test.ts` (14): create with members and guests, validation and
  limits, 404s, one person in many teams across sports and several in one sport, sport filter,
  someone else's teams with my role, captain-only actions, re-adding who left, the 30 cap, roles
  (guest can't captain, last captain), removing, hand-over, deleting when no registered member
  remains, deleting keeps matches, team in a match (sport check, record, recent matches), blocked
  accounts. App: 4 draft-store tests (fill a side, replace, unlink, reset, basketball subs and name).

### 2026-11-14: Render keep-alive; Neon move to Singapore prepared
- Why: Render's free plan sleeps after 15 min idle (~50 s cold start), and Neon is in us-west-2
  (Oregon) while the API is on Render Singapore, so every query is a trans-Pacific round trip.
- Keep-alive (`backend/src/utils/keep-alive.ts`, started in `server.ts`): pings its own
  `<RENDER_EXTERNAL_URL>/health` every 10 min, only between `KEEP_ALIVE_HOURS_IST` (default 6-24
  India time). Not 24/7 because the 750 free instance hours/month are shared by every free service
  in the Render workspace (dock-yard, fleet-tat and t_erp are also free there); 18 h/day ≈ 560 h.
  Off locally (no URL). A self-ping can't wake a sleeping server, so `.github/workflows/wake-api.yml`
  pings `/health` daily at 06:00 IST (00:30 UTC).
- Tests: `utils/keep-alive.test.ts` (20): window parsing and validation, same-day and past-midnight
  windows, IST half-hour offset, interval/stop, skipped outside the window, failed and non-2xx pings
  logged without stopping, timer is `unref`ed, env defaults and rejections.
- Neon: the database is Postgres 18 (41 MB, 83 tables in `public`, `pgcrypto`). The Singapore
  (`aws-ap-southeast-1`) project still has to be created; then dump/restore and swap the Render env
  vars. `pg_dump` 18 is in the `pg18` micromamba env (`/home/dell/tools/mamba/envs/pg18/bin`); the
  default `psql`/`pg_dump` are 16 and refuse an 18 server. Locally, `sslmode=verify-full` needs
  `&sslrootcert=system` for psql.

### 2026-11-11: Web app (PWA) on Expo Hosting (commit `8ed21ba`, branch `feat/pwa-web-app`, merged 2026-11-20)
- Why: no Apple developer account yet, so iPhone users get the app as a PWA (Safari → Share → Add to
  Home Screen). Android users can use it too, or the APK.
- Live at **https://radsadi26-project-x.expo.app** (Expo Hosting, `radsadi26` account, project
  `project-x`). Deploy: `cd frontend && npm run web:deploy` (exports with the Render API URL, then
  `eas deploy --prod`). `web.output: 'single'` (one index.html for every route). Not automatic:
  redeploy by hand after merging to `main` (last deployed 2026-11-20 from `e70aec8`).
- PWA files in `frontend/public/`: `index.html` (manifest link, iPhone home-screen tags, theme colour,
  service worker registration, phone-width column on wide screens), `manifest.json`, icons
  (192 / 512 / maskable / apple-touch, made from `assets/icon.png`), `sw.js` (network first; keeps the
  last app shell for offline opening; never caches API calls).
- Web versions of native-only pieces (Metro picks `*.web.ts(x)` on web):
  `shared/storage/kv(.web).ts` (SecureStore on phones, localStorage in the browser; session, theme,
  scoring prefs and game clocks use it); `shared/ui/alert(.web).ts` → `showAlert` (React Native's
  Alert does nothing on the web; all 10 confirmations now use it); `shared/ui/DatePicker(.web).tsx`
  (native picker / `<input type=date|time>`); `features/auth/social/google|apple.web.ts` (off on the
  web; Login hides the Google / Apple buttons, Settings can't link them there). Haptics are skipped.
- API: Render `CORS_ORIGINS=https://radsadi26-project-x.expo.app` (set 2026-11-11 with the owner's
  OK). Other origins stay blocked; the native apps don't send an Origin.
- Packages: `react-native-web`, `@expo/metro-runtime` (`npx expo install`).
- Tests: `alert.web.test.ts`, `kv.web.test.ts`, `DatePicker.web.test.tsx`.
- Web limits: no push notifications, no Google / Apple sign-in, keep-awake depends on the browser.
- Black-screen fix (2026-11-11): `public/index.html` now (1) adds what older iPhone Safari lacks before
  the app runs: `requestIdleCallback` (expo-router's tab `Lazy` calls it unguarded, which crashes
  Safari after login), `Array#at / findLast / findLastIndex / toSpliced / toSorted / toReversed`,
  `String#at`, `Object.hasOwn`; (2) shows "Loading ProjectX…" until the app draws, and the root
  layout keeps showing it on the web while fonts and the session load (it rendered nothing before);
  (3) if the app crashes while starting, shows the error and browser version with "Try again" instead
  of a black screen (`window.__appStarted` turns this off once the app is up).

### 2026-11-10: Android fix for the basketball setup rules card; first EAS build (commit `b5f34e9`, branch `feat/pwa-web-app`, merged 2026-11-20)
- Basketball setup: the rules card ("Points per basket", shot clock, foul limit, timeouts) and the
  timed card ("4 quarters / 2 halves / 1 game") showed as tall empty boxes on Android. Their
  segmented buttons had `flex: 1` inside the setting row's content-sized right side, which Android
  measures at zero width. `Seg` now grows only with `grow` (the full-width "Players a side" and
  "Court" bars). Test: `screens/BasketballSetupScreen.test.tsx`.
- EAS: project `project-x` on the `radsadi26` Expo account (`app.config.ts` has `owner` and
  `extra.eas.projectId`), Android keystore kept by Expo. EAS installs with npm 10, which rejected the
  lockfile (expo-router's optional `react-dom` resolved to 19.3.1 against `react` 19.3.0), so
  `react-dom` is pinned to 19.3.0 via `npx expo install react-dom`.

### 2026-11-10: Live is green; tab labels stay on one line (commit `815ab74`, PR #2)
- `LIVE` (shared/theme/colors.ts) is now green `#22C55E`: LIVE badges, live dots and borders, the
  "Live now" dot on Home, "IN PROGRESS" chips and the court board's Live count. Unread counts,
  likes, disputes and the scoring-duties count keep the red, now named `ALERT`.
- Bottom tab bar: labels are one line and shrink to fit (down to 80%), so "Tournaments" no longer wraps.

### 2026-11-10: Basketball 5v5 substitutions on the board
- From `ProjectX App Screens (2).html`: it changes only the 5v5 live screen. Each team card has
  **⇄ SUB** next to FOUL (hidden when nobody on the bench can come on). It pauses the clock, then
  the card's chips ask "SUB · WHO'S COMING OFF?" and then "#7 OFF · WHO'S COMING ON?" (CANCEL at
  either step). A 5th foul, whether credited from the chips or the ⋯ sheet, asks "#7 FOULED OUT ·
  WHO COMES ON?" (LATER keeps them on). It sends the existing `sub` event, so the engine, API and DB
  are unchanged. Sub plays now read "Sub · #18 Karan on, #7 Arjun off".
- Tests: 4 new cases in `components/basketball/Board.test.tsx`; checklist §17c.
- This entry and the 2026-11-08, 2026-11-03 and 2026-10-31 entries below were committed in d25d04b
  (branch `feat/basketball-box-cricket`).

### 2026-11-08: Basketball is a live sport
- Engine: new `baskets` plugin (`backend/src/engine/scoring/plugins/baskets.ts`, tests in
  `baskets.test.ts`). Two ways a game ends: **first to N** (default 21, optional win-by, a 10 min
  limit after which the leader wins and a tie goes to "next basket wins"), or **timed** (1, 2 or 4
  periods, overtime until someone leads). Events: `score` (1/2/3, optional player, assist, clock),
  `foul` (personal, shooting, technical, unsportsmanlike), `timeout`, `sub`, `tag` (credit the last
  basket or foul to a player), `possession`, `period_end`, `result_total` (typed-in timed result).
  Enforces 3-pointers off, fouling out (no scoring or coming back on), timeouts per half or game,
  team fouls per period or game (bonus). New `ScoreSummary.game` (`GameDetail`: period, clock at the
  last play, possession, team fouls/bonus/timeouts, per-player lines, the full play list).
- Catalog: `basketball` (id 9, category team), formats 3v3 / 4v4 / 5v5 (1-12 a side), rulesets
  3v3 first to 21 (default), 4v4 2 × 10 min, 5v5 4 × 10 min. **Needs `npm run db:seed`** on each
  database (done on `project_x`).
- DB: migration `5_jerseys` (applied to `project_x` with the owner's OK):
  `match_participants.jersey_number` (0-99, unique per side) and `match_sides.color` (`#RRGGBB`).
  `POST /matches` takes side `name`, `color` and player `jerseyNumber`; match views return them.
- Public match page: a column per period plus the total.
- App, from `ProjectX App Screens (1).html`: Basketball setup (quick starts, players a side, court,
  first-to or timed, periods, minutes, 1·2 or 1·2·3), Teams (half-court preview, names, jersey
  colours, subs, "Who scored too" / "Team score only"; 5v5: starting five on court, tap to swap with
  the bench), Jersey numbers (court + bench, number pad, clash check, auto-number, Tip off), live
  scoring (3v3 layout: clock, shot clock, ball, team cards with "N to win" and per-player lines; 5v5
  layout: period, big clock, 24/14 resets, possession arrow, foul dots, timeouts; inline "Who scored
  +2?" / "Foul by who?" chips), the foul sheet (kinds, foul-out warning, timeouts, substitution, end
  the period, match menu), the who-scored sheet (assist, and-one), quarter break, box score on the
  result screen (period table, players, player of the game, rematch keeps teams and numbers), game
  timeline (`/match/[id]/timeline`: lead chart, lead changes, ties, best run, biggest lead, key
  moments per period, box score), spectator view, and Enter a result (−/+ with the design's checks).
  Clocks: `store/clock.store.ts` (saved per match in SecureStore). Helpers: `features/match/basketball.ts`.
- Not built from the design: misses (so no "5/9" shooting splits), the top scorer on Enter a result,
  and the who-scored sheet's auto-close timer (it opens from "Last play"; the inline chips do the quick path).
- Tests: engine `baskets.test.ts` (31), API `flows.api.test.ts` basketball flows (create, live with
  tags/fouls/subs/undo, 5v5 overtime and foul-out, typed-in results, knockout), app
  `basketball.test.ts`, `components/basketball/Board.test.tsx`, `store/draft.store.test.ts`,
  `store/clock.store.test.ts`.
- Test harness: access tokens now last 4 h in tests (was 15 min). `flows.api.test.ts` runs about 18 min
  against remote Neon and signs in once, so its last tests were getting 401s.

### 2026-11-03: Box cricket rules and players a side are configurable
- Engine (`plugins/overs.ts`): new optional `playersPerSide` (1-11): no side may list more players,
  and wickets / super-over wickets can't outnumber it (last man stands = as many wickets as players).
  Wickets now go to 11. New optional plugin method `describeRules(config)` and core helper
  `rulesName()` (`replay.ts`): cricket names the rules as played ("5 overs · 4 wickets · 6 a side ·
  4-ball overs").
- API: match views (`ruleset.name`) and tournament events use that name, so changed rules show
  everywhere. Events with a players-a-side rule report it as `format.playersPerSide` (the app asks
  for that many players per entry) and refuse bigger entries (400).
- App: "Change a rule" is now on a friendly's setup too, not just Add event, through one shared
  `components/RulesSheet.tsx`; the rule list moved to `rules.ts` (`EDITABLE_RULES`, `changeRule`,
  `rulesTitle`, `overrideFrom`, `maxPlayersPerSide`). Cricket offers players a side, overs (1-50),
  wickets, balls an over (1-10), runs for a wide / no-ball (0-2), super-over overs and wickets.
  Fewer players a side pulls the wickets down with it. The friendly lineup is capped at the players a
  side ("Players · 6 a side"); the change goes with live matches, typed-in results and rematches.
- Tests: engine cases in `overs.test.ts`, two new API flows (changed friendly rules, players a side
  in a tournament), app `CricketBoard.test.tsx` rule helpers and `RulesSheet.test.tsx`.

### 2026-10-31: Box Cricket is a live sport
- Engine: new `overs` plugin (`backend/src/engine/scoring/plugins/overs.ts`, replaces the parked
  engine, tests in `overs.test.ts`). Balls with runs 0-6, wide, no-ball and wicket; overs, wickets or
  passing the target end an innings; "End innings"; swap who bats before the first ball.
- A level match goes to a super over, repeated until someone wins, so a played match always has a
  winner and knockouts and standings needed no change. Friendlies can't end as a tie.
- Team totals only: no batter or bowler stats. Standings use wins, then run difference (no net run rate).
- Catalog: `box-cricket` active, format Team (1-11 a side, sides may differ), rulesets 6 overs · 5
  wickets (default), 4 · 3, 8 · 5, 10 · 7. **Needs `npm run db:seed`** on each database: deploys don't seed.
- App: cricket scoreboard and number pad on the score screen (`components/CricketBoard.tsx`), "Who
  bats first?" toss, spectator, result, manual entry (runs, plus a super over row), tournament rules
  and standings wording. New `ScoreSummary.ticker` (this over's balls); live cards carry `scoringModel`.
- Public match page: cricket columns and score.

### 2026-10-27: Hosted test backend on Render, EAS build profiles
- API runs on Render (free plan, Singapore) as `project-x-api` at `https://project-x-api-yf0w.onrender.com`,
  auto-deploying `main`. Build: `cd backend && npm ci && npm run build`; start is `cd backend && npm start`
  only (checked 2026-11-10): it does **not** run `db:deploy`, so migrations and the seed are run by hand. It's in `NODE_ENV=development` with `SMS_PROVIDER=dev` (fixed OTP) for closed testing.
  The free plan sleeps after 15 minutes, so the first request after that takes about 50s.
- App: `frontend/eas.json` adds `development`, `preview` (internal; an APK on Android, ad hoc on iOS)
  and `production` profiles. `preview` and `production` set `EXPO_PUBLIC_API_URL` to the Render URL.
- The 2026-10-25 entry below was committed in 9198f1b.

### 2026-10-25 — Follower / following lists, remove follower, photo viewer (uncommitted)
- API: `GET /users/:id/followers` and `/following`: newest first, search by username / name,
  keyset paging. `DELETE /users/me/followers/:id` removes a follower and their follow notification,
  without telling them. Follower counts now leave out suspended accounts so they match the lists.
- App: the counts on Profile and on another player's profile open `follows/[id]` (FollowListScreen),
  with Followers / Following tabs, search, Remove (with a confirm) on my own followers, and
  Follow / Following / Follow back elsewhere. Tapping a profile photo opens it enlarged
  (`ExpandableAvatar` / `PhotoViewer` in shared/ui, React Native `Modal` + `Animated`, no new packages).
- Tests: `users/__tests__/follows.api.test.ts` (14), covering auth, validation, order, paging with the
  cursor row unfollowed mid-walk, search escaping, viewer-relative flags, suspended and blocked
  accounts, remove (idempotent, own followers only, re-follow). Checklist §14, §36 and new §36b.

### 2026-10-25 — Forgot password / code login say when there's no account (uncommitted)
- `POST /auth/password/forgot` and `/auth/phone/start` now return 404 `NO_ACCOUNT` for an unknown
  username/email/phone and 403 `ACCOUNT_DISABLED` for a suspended one, instead of a silent 200
  ("If an account exists…"). Found in testing: the app said "We texted a code" for an identifier
  with no account, so the dev code `123456` was rejected as "incorrect or expired". SMS failures
  now surface as 503 `SMS_UNAVAILABLE` instead of being swallowed.
- Tests: lookup by username/email/phone in any case and spacing; unknown → 404 with no SMS;
  suspended → 403 (and its last code stops working); a newer code replaces the old; a used code
  can't be reused. Checklist §5 and §7 updated.

### 2026-10-25 — Fewer database round trips: Prisma `relationJoins` (uncommitted)
- Why: the round-robin flow test timed out (240 s). Measured: each Neon round trip is ~480 ms from
  here (us-west-2; the Singapore move is still not done), and Prisma ran one query per `include`d
  relation: a fixture result took 144 queries (52 s), a draw 71 (82 s), creating a tournament 18.
- Fix: `previewFeatures = ["relationJoins"]` in `schema.prisma`, so each include tree is one joined
  query. Now: fixture result 58 queries (25 s), draw 26 (10 s), create tournament 7 (2.9 s), event
  view 51 → 13. No code changes; same results.
- Still to do: `fixtureManualResult` starts a live match and then records the result in a second
  transaction, loading the match view ~6 times; folding that into one transaction would cut ~30 more.
  Moving Neon to Singapore remains the biggest win.

### 2026-10-25 — Notifications: bell on Home (uncommitted)
- DB: migration `4_notifications` (applied to `project_x`) reuses the legacy `notification` table:
  adds `actor_id` (FK `usr_user`, cascade), type_master rows 1401–1404 (also in `seed.ts`), and indexes
  for the list, the unread count and post cleanup. `schema.prisma` names the two `usr_user` relations
  (`NotificationRecipient`, `NotificationActor`).
- Backend: new `modules/notifications` (codes, repository, router at `/api/v1/notifications`); likes,
  comments, new posts, post deletion, follows and unfollows write or remove notifications; Swagger
  tag "Notifications"; `__tests__/notifications.api.test.ts` (15 tests: auth, validation, follows, posts,
  likes, comments, truncation, deletes, read state, paging, blocks, suspended actors; all passing).
- App: `bell` icon; Home header bell (left of search) with a red unread badge (polled every 30 s while Home is
  focused); new `/notifications` screen (`features/notifications`), paginated, tap → post or profile.
- `docs/TESTING_CHECKLIST.md`: new Part 0 (architecture) and Part H (cross-cutting checks); page 11b; the
  missing API-only routes (`/health`, `/sports/:slug`, `/fixtures/mine`) in Part D; notification rows on pages 11, 33, 34, 35, the table
  index, and Part G notes. Not yet checked on a device.

### 2026-10-25 — Expo SDK 57 → 58 (uncommitted)
- Why: the iPhone App Store's Expo Go only runs SDK 58, so the app couldn't be opened there.
- `frontend/package.json` + lockfile (regenerated from scratch): every `expo-*` package to ~58,
  `react-native` 0.88.0, `react` 19.3.0, matching `@types/react`, `jest` 30, `jest-expo` 58,
  `eslint-config-expo` 58, `@react-native/jest-preset` 0.88. `expo-doctor`: 20/20 checks passed.
- Breaking API fix: `shared/ui/TabBar.tsx`. SDK 58's tab bar props no longer include `navigation`;
  it now uses `emitter.emit` + `navigateToTab(route.key)`.
- Type-only fixes: refs typed as `ScrollViewInstance` (`BracketScreen`) and `TextInputInstance`
  (`Inputs` OTP field); `HomeScreen` FlatList footer uses `undefined` instead of `null`.
- Logout fix: `src/app/_layout.tsx` sets `redirectTo="/welcome"` on the `(app)` guard. Without it,
  SDK 58 falls back to `/`, the pathless-group path that resolves to the guarded home tab, so signing
  out landed on Expo Router's dev Sitemap ("System Information").
- Verified: typecheck clean, lint 0 errors, and Metro serves `exposdk:58.0.0` with a working iOS bundle.
  Not yet checked on a device.

### 2026-10-25 — Swagger covers every route; testing checklist (uncommitted)
- `backend/src/docs/openapi.ts`: added the 20 routes that were missing, for 102 operations in all:
  auth register/verify, username-available, sessions, sign-out-others, identities; match details;
  players claimable (+ the `claim` body); tournaments `me/matches` and `:id/fixtures`; removing a
  court scorer; Users (search, profile, matches, follow) and Media (upload, `/media/:id`). Also added
  missing query params (`sport`, `filter`, `q`) and removed the out-of-date "chat tables not applied"
  note. `claimSchema` is now exported from `players.routes.ts`.
- `docs/TESTING_CHECKLIST.md`: a page-by-page manual test plan listing the tables, Redis keys and
  services each screen reads and writes.

### 2026-10-23 — Live scoring speed and safe finishing (uncommitted)
- Backend: `LivePersister` writes up to 100 queued jobs per transaction (`LiveStore.peekJobs` /
  `ackJobs`, Redis `LRANGE` + `LTRIM`); `MatchesService.persistJobs` inserts new events with one
  `createMany` and rebuilds projections once per batch. Without Redis, development now scores in
  the background too (`app.ts`); production without Redis is unchanged. Guest merge transaction
  limit raised to 60 s.
- App: `RequestOptions.timeoutMs`; match create / complete / retire / walkover / abandon wait 90 s.
  Finishing waits up to 60 s for queued points, then shows "Still saving the last points" rather
  than acting on an old version; Finish stays enabled and reads "Finish match · saving points".
- Checked: backend and app typecheck, live-store tests (5). Not yet tried on a device.

### 2026-10-21 — App rebuilt from the ProjectX-UI designs (commit `64654ac`)
- Every design in `ProjectX-UI/screens/` has a route (see "App navigation"); new design system
  (handoff tokens, Big Shoulders Display + Instrument Sans) and shared UI kit in `shared/ui/`.
  Old screens moved to `frontend/legacy-ui/` (excluded from tests).
- Tabs: Home, Tournaments, + (new match), Chats, Profile. Match flow: sport → setup (+ add player /
  guest) → serve first (coin toss) → one generic `ScoreScreen` for all six sports, with scorer menu
  and retire sheets, the finished state, spectator view, result, enter / confirm result.
  Tournament organiser and player screens (create, events, entries, draw, groups, bracket, podium,
  schedule, courts, staff, fixtures, register, my matches).
- Optimistic scoring: the backend's scoring engine is copied into `frontend/src/engine/scoring`
  (`npm run sync-engine`); `useLiveScoring` shows taps at once and sends a queue.
- Auth: sign-up in 3 steps (`/register/start` phone + username → `/register/verify` code → token →
  `/register/complete`), `/username-available`, login by password or SMS code, devices list and
  sign-out-others, linked Google/Apple identities. Onboarding: pick sports, claim guest matches
  (`/players/claimable`, explicit `/players/claim`).
- New APIs: `/users` (search, profile, matches, follow), `/media` (photo upload / serve),
  `/matches/:id/details`, `/tournaments/me/matches`, `/tournaments/:id/fixtures`, fixture scorer
  removal; posts take `mediaIds` (≤ 4) and an attached `matchId`; chat messages can carry a match.
- Prisma migration `3_app_redesign`: chat tables (from the 2026-09-29 proposal) + `chat_message.match_id`,
  `auth_identity`, `media_files` (photos as `bytea`, ≤ 3 MB), `social_post.attached_match_id`,
  `usr_user_profile.city`, `auth_session.device_name`, `tournaments.entry_fee`. Whether it has been
  applied to `project_x` was not re-checked on 2026-10-23 (the database was unreachable).
- Public pages `/s/:token` and `/t/:slug` restyled to the PublicMatch / PublicTournament designs.
- New dependencies: backend `swagger-ui-express`; app `@expo-google-fonts/*`,
  `@react-native-community/datetimepicker`, `expo-clipboard`, `expo-device`, `expo-haptics`,
  `expo-image-manipulator`, `expo-image-picker`, `expo-keep-awake`, `zod` (dev builds need a rebuild).
- New docs: `docs/auth-tables-and-flow.md`, `docs/product-modules-tournaments-scoring.md` (+ PDFs).

### 2026-10-19 — Welcome screen redesign
- `/welcome` rebuilt to the four `pics/0x · …@2x.png` designs (Live scoring, Your people, Ratings,
  Crew): court backgrounds and the rating sparkline are drawn with `react-native-svg` (new
  dependency, in Expo Go; dev builds need one rebuild). Screen is dark in both themes; system font,
  not the designs' typeface; sport icons from the existing icon set.
- The old `pics/` screenshots (onboarding…settings, `image*.png`) were removed from the working tree.
- Not yet checked on a device.

### 2026-10-19 — API docs (Swagger)
- OpenAPI 3.1 spec for all 82 operations in `backend/src/docs/openapi.ts`, served by
  `swagger-ui-express` at `/docs` (spec at `/docs/openapi.json`). Request bodies are generated from
  the routes' Zod schemas (`z.toJSONSchema`), so they track validation automatically; response
  shapes and error codes are written by hand and must be updated when `*.types.ts` or the services change.
  A new route must also be added there.
- `API_DOCS` env var; the docs router relaxes the CSP's `upgrade-insecure-requests` so the UI loads over plain http.

### 2026-10-14 — Pivot: racket sports first, generic core, tournaments
- Prisma adopted: `0_baseline` (46 existing tables, marked applied), `1_core_schema` (31 new tables),
  `2_updated_at_defaults`; applied to `project_x`. Only existing-table change: `social_post.match_id`
  FK now points at `matches` (no rows used it). Seeded 8 sports (5 active), 21 rulesets; backfilled
  5 players, their sports and ratings from the legacy tables.
- Engine: scoring plugins (rally, side-out, tennis), tournament engine, rating interface.
- Backend: new `sports`, `players`, `matches`, `tournaments`, `public` modules; profile and feed read
  the new tables; old `modules/match` removed; football/cricket engines parked.
- App: quick start with guests and manual results, generic live scoring screen, share links,
  confirmations, tournaments (create, categories, entries, seeding, draw, bracket, standings,
  fixtures with court/time, walkover, results, staff and court scorers).
- Tests: engine (scoring + tournaments), live store, auth API and end-to-end flows against a
  throwaway schema built from the migrations (`src/test/harness.ts`).

### 2026-10-06 — Scoring & tournaments design
- New `docs/scoring-and-tournaments.md`: real-time scoring targets and architecture (WebSockets +
  Redis pub/sub, shared engine for optimistic scoring, offline queue, assigned scorers), scoring
  changes for tournaments (goal scorers, cards, penalties, cricket striker/bowler, super over,
  guest players), the tournament model (organizations, departments, categories, entries, stages,
  groups, fixtures → `match_master`), per-sport rules / points / tiebreakers, all leaderboards,
  tables, APIs, a three-phase build plan and the decisions needed from the owner.
  `docs/database-design.md` Module 14 now points to it. Documentation only.

### 2026-10-05 — Strava-style UI
- Frontend: both themes moved to Strava's look (`#FC5200`, flat, no glow; dark = `#141414` cards on
  black). New `/welcome` screen is the first signed-out route (`(auth)/_layout.tsx`
  `initialRouteName`). Log In / Create an Account restyled after Strava, keeping username + password.
  `AuthScreenLayout` rewritten (back arrow by default; `BrandHeader` removed). Flat five-tab
  bar (Home, Sports, Play, Matches, You) replaces the raised +. Home: title app bar, streak card
  (`feed/streak.ts`), "Live now" strip, Strava-style activity cards (`PostCard`), floating + for a new post.
- Shared components: `TextField` icon optional; `OutlineButton` takes an `icon`; `PrimaryButton`
  has no chevron by default; `BackButton` is a plain arrow (fallback `/welcome`); `AppHeader` takes
  a `title`; `Screen` takes a `background`; `OrDivider` says "or". Android `elevation` removed from
  glow-styled buttons.
- Backend: feed/post `match` gains `format`, `durationSeconds` and `result` (joins
  `mst_sport_format`, `match_result`); no schema change.
- Tests: frontend 64 (new: welcome, sign-up, streak, activity time/duration). Not yet checked on
  a device or emulator (the headless emulator came up "unauthorized" to adb).

### 2026-10-05 — Database design per module
- New `docs/database-design.md`: data store, tables (live / unused / drafted / proposed) and data
  flow for every module, including the not-started ones (teams, venues, bookings, events,
  tournaments, communities, search, notifications, realtime), plus a proposed `type_master`
  allocation (categories 14–24). Documentation only: no schema or code changes.

### 2026-09-29 — Redis, posts, messaging
- Diagnosed slowness: ~350 ms per query to Neon us-west-2 from India (see "Performance and Redis").
- Backend: optional `REDIS_URL` (ioredis). Live match state and scoring in Redis with ordered,
  idempotent background writes to Postgres (`modules/match/live/`, tests in `live.test.ts`);
  session-check cache; `src/cache/cache.ts` (Redis / memory). New `social` module (`/api/v1/posts`:
  create, get, delete, like, comments) and `chat` module (`/api/v1/conversations`). Feed posts
  gained `visibility`. `type_master` seed: 802 Post, 1201/1202 visibility, 1301/1302 conversation type.
- Proposed schema change for the owner: `docs/sql/2026-09-29_messaging_and_indexes.sql`
  (chat tables + indexes). Not applied yet; the chat API returns 500 until it is.
- Frontend: New post, Post (comments), Messages, New message and Chat screens; working like
  button; Home header has New post and Messages (unread badge). Shared `Composer`; `Screen` takes a
  `footer`; `IconButton` takes a `badge`.
- Not done: the backend auth test harness (`__tests__/test-app.ts`) still imports a removed module
  (pre-existing, see 2026-09-26 notes).

### 2026-09-29 — Redesign to the `pics/` designs; Strava-style light mode
- Frontend only. New palettes (dark from the designs, light like Strava), tokens (`radius.card`,
  `typography.overline` / `sectionTitle` / `screenTitle`, `spacing.screen` 16; auth screens keep 26).
- New shared components: `AppHeader`, `TopBar`, `BrandLogo`, `IconButton`, `LiveBadge`,
  `TeamBadge`, `UnderlineTabs`, `ListGroup` / `ListRow`, `TabBar`. `Avatar` gets per-name colours
  and an optional orange ring; `EmptyState` is the centred icon + pill button from the designs
  (with an error tone); `Screen` takes a pinned `header` and `padded`.
- Tabs are now Home (feed), Sports, +, Matches, Profile; `/feed` was folded into Home, the old Home
  dashboard became Sports; new `/matches` and `/settings`. Sign out moved to Settings.
- Not from the designs yet: stories, notifications, messages, events, venues, bookings,
  communities, create post (no backend for them). No custom font (the designs use Ubuntu).

### 2026-09-29 — Match scoring for all six sports; Play and Feed tabs
- Backend: new `match` module (`/api/v1/matches`: setup, live, create, get, events, undo, finish,
  abandon) with three scoring engines (rally, timed goals, overs) covering the six sports, Elo
  ratings, and one-transaction result saving (stats, ratings, history, feed post).
  `GET /api/v1/players` (player search). Match history excludes abandoned matches.
  `AppError.notFound` added.
- Database (project_x, data only, no schema changes): `npm run seed` now also inserts `type_master`
  (29 lookup rows, fixed ids), `mst_sport_format` (9), `mst_sport_scoring` (9),
  `mst_sport_period` (20), `mst_sport_event` (8), `mst_sport_stat` (16). Done on project_x.
- Frontend: four tabs (Home, Play, Feed, Profile) and a match screen (`/match/[id]`). Home's feed
  moved to the Feed tab; "Start a match" enabled; match rows and posts open the match. New shared
  `ChoiceChips` and `OutlineButton`.
- Checked: engine and Elo unit tests (backend 19), a full end-to-end run of every flow against
  project_x inside a rolled-back transaction (create, score, stale version, undo, finish, ratings,
  history, feed post, draw, tie-break chase, abandon, player search), frontend 53 tests, typecheck, lint.
- Dev machine: Metro did not see new files because `fs.inotify.max_user_instances` (128) was
  exhausted; raise it (`sudo sysctl fs.inotify.max_user_instances=512`) and restart Metro.

### 2026-09-29 — Home and Profile (Module 1 profile + basic Module 3 feed)
- Backend: new `profile` module (`GET /sports`, `GET/PATCH /profile/me`, `PUT /profile/me/sports`,
  `GET /profile/me/matches`) and `feed` module (`GET /feed`). `npm run seed` inserts the six MVP
  sports into `mst_sport` (done on project_x: ids 1–6). pg now parses `timestamp` columns as UTC.
- Frontend: bottom tabs (Home, Profile), Edit Profile screen, shared `Avatar` (initials), `Card`,
  `SectionHeader`, `EmptyState`; `Screen` gained pull-to-refresh and `edges`; `TextField` supports
  `multiline`; `BackButton` takes a `fallback`. Sign out moved to the Profile tab.
- Decisions: city and photo deferred (no city table, no storage yet); follow status codes defined
  in code (`type_master` still empty).
- Checked: new SQL exercised against project_x with sample data inside rolled-back transactions
  (history outcomes, feed follows/blocks, pagination with equal timestamps). Frontend: 41 tests,
  typecheck and lint pass.

### 2026-09-26 — Auth moved onto the owner's `project_x` schema
- The backend had been pointed at Neon database `neondb` and used a schema of our own (`users`,
  `user_identities`, `auth_sessions`, `schema_migrations`). The owner's schema lives in database
  `project_x`. `DATABASE_URL`/`DATABASE_URL_DIRECT` now point there, and the auth repository
  was rewritten against `usr_user`, `usr_user_profile`, `auth_session`, `auth_otp`,
  `auth_login_log` and `auth_password_history`. No tables were created or altered in `project_x`.
- API: sign-up requires `username`; login and password reset accept username/email/phone;
  `user` gains `username`; Google/Apple sign in existing accounts only (new 404 ACCOUNT_NOT_FOUND).
- OTP moved from Twilio Verify to our own codes in `auth_otp`. Env `TWILIO_VERIFY_SERVICE_SID`
  replaced by `TWILIO_FROM_NUMBER`.
- New dependency: `libphonenumber-js` (backend) to split E.164 numbers into calling code + number.
- Integer status codes defined in `auth.types.ts` (see "Status codes"); `type_master` is empty.
- Frontend: username field on sign-up, "Username, email or phone" on sign-in and forgot password,
  username on Home.
- Still to do: rewrite the backend test harness; delete `src/database/migrate.ts` and
  `src/database/migrations/` and the old tables in `neondb` (left in place pending the owner's OK).

### 2026-09-24 — Expo Go support for quick device testing
- `frontend/src/features/auth/social/google.ts` now imports `@react-native-google-signin/google-signin`
  lazily (dynamic `import()`), so the app starts in Expo Go; Google sign-in there reports
  PROVIDER_NOT_CONFIGURED. No behaviour change in development/production builds.

### 2026-09-24 — Android toolchain set up on the dev machine

- Android Studio at `/opt/android-studio`, SDK at `~/Android/Sdk`. The first Gradle build
  auto-installed platform 36, build-tools 35, NDK 27.1.12297006 and CMake 3.22.1.
- The build failed with Java 25 (Android Studio JBR): `configureCMakeDebug` "A restricted
  method in java.lang.System has been called". Fixed by building with Temurin JDK 17
  (`~/.jdks/jdk-17.0.20.1+1`, checksum verified).
- Network quirk on this machine: some download hosts are reachable only over IPv4 and others
  only over IPv6, so Java downloads can time out. The Gradle 9.3.1 distribution was fetched
  with curl (SHA-256 verified) into `~/.gradle/wrapper/dists/`. If dependency downloads time out,
  rerun with `-Dorg.gradle.internal.http.socketTimeout=120000
  -Dorg.gradle.internal.repository.max.retries=10`.

### 2026-09-24 — Authentication module implemented

- **Backend** (`backend/`, new): Express 5 + TypeScript (ESM, TS 6), `pg`, Zod, argon2, jose,
  Twilio Verify, google-auth-library, pino, helmet, express-rate-limit. Tests: Vitest + Supertest,
  which run against the real Neon DB inside a throwaway `test_auth_<random>` schema via
  `DATABASE_URL_DIRECT`. (Vitest instead of Jest: the backend is native ESM, which Jest handles poorly.)
- **Database:** migration `001_auth.sql` applied to Neon `neondb` (`users`, `user_identities`,
  `auth_sessions`, plus runner table `schema_migrations`).
- **Frontend** (`frontend/`, new): Expo SDK 57 (React Native 0.86, React 19.2) blank-typescript
  template + Expo Router, expo-secure-store, zustand, @react-native-google-signin/google-signin,
  expo-apple-authentication, expo-dev-client, expo-system-ui, expo-asset; tests with jest-expo +
  @testing-library/react-native 14 (its `render` and `fireEvent` are async, so await them). Template
  `App.tsx`/`index.ts`/`app.json` replaced by Expo Router + `app.config.ts`. Lint tooling
  (`eslint`, `eslint-config-expo`, `@react-native/jest-preset@0.86`, `test-renderer`) was installed
  with `--legacy-peer-deps` because of an optional `react-dom` peer conflict in Expo 57.
- Design screenshot moved to `docs/design/login-dark.png`.
- Verified: backend 27 tests, frontend 30 tests, typecheck, lint, `expo-doctor` (21/21), Android
  JS bundle export, Android prebuild. **Not yet run on an emulator:** this machine has no
  Android SDK/JDK.
- Twilio/Google/Apple credentials not provided yet: local `.env` uses `SMS_PROVIDER=dev`
  (`DEV_OTP_CODE=123456`); Google/Apple respond "not configured" until their IDs are set.

### 2026-09-24 — Neon database inspected, first screenshot received

- Neon `neondb`: PostgreSQL 18.6, only the `public` schema, **no tables, enums, functions or
  extensions** (only `plpgsql`). No existing auth schema, so the auth schema must be designed by
  us and applied as a migration (see Auth module notes once approved).
- `backend/.env` created locally (git-ignored, verified with `git check-ignore`) holding
  `DATABASE_URL` (Neon pooled endpoint).
- Design reference: `image.png` (repo root), dark-mode Login screen. Visual tokens taken from it:
  background near-black (~#0B0B0B), input/card surface ~#1A1A1A with a subtle border, primary
  orange ~#FF6B00 (logo tile, "X" in the wordmark, Sign in button with an orange glow), accent
  links in orange ("Forgot password?", "Create account"), muted grey secondary text, pill buttons.
- Login screen elements: logo + "ProjectX" wordmark, "Welcome back, athlete." heading, subtitle,
  "Email or phone" input, password input, "Forgot password?", "Sign in" primary button, "OR"
  divider, "Google" and "Phone" secondary buttons, "New here? Create account".

### 2026-09-24 — Product decisions received

- Database host: **Neon** (serverless PostgreSQL). Implications: connect over TLS
  (`sslmode=require`); use Neon's pooled connection string (`-pooler` host) for the API and the
  direct (non-pooled) string for migrations.
- Theming: app ships **dark mode and light mode**. Dark theme follows the supplied screenshots;
  light theme uses the same layout with an orange + white palette.
- Credentials: Neon connection strings go in `backend/.env` only (git-ignored), never in chat,
  code or commits.

### 2026-09-24 — Initial repository inspection

- Repo state: no commits yet on `master`; `backend/`, `frontend/`, `docs/` exist but are empty;
  `README.md` is empty; `.gitignore` covers `node_modules`, `.env*` (except `.env.example`),
  `dist/`, `build/`, logs, IDE folders.
- Local toolchain observed: Node v24.18.0, npm 11.16.0. Not found on this machine: `psql`,
  Java/JDK, `ANDROID_HOME` (needed later to run Postgres locally and build the Android app).
- Created this `wiki.md`.
- Waiting on: authentication UI screenshots and PostgreSQL auth table schemas before
  implementing the Authentication module.
