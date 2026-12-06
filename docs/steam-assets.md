# Steam asset downloads

The userscript speaks Steam's content protocol itself (like DepotDownloader), from the browser:

1. **Server list**: `ISteamDirectory/GetCMListForConnect` (through the userscript manager, so no CORS).
2. **Connect**: WebSocket to a Steam CM server (`wss://<cm>/cmsocket/`), protobuf framing, `ClientHello`.
3. **Sign in**: `Authentication.GetPasswordRSAPublicKey` → RSA-PKCS1 encrypt the password → `BeginAuthSessionViaCredentials` → Steam Guard code (`UpdateAuthSessionWithSteamGuardCode`) or approval in the Steam app → `PollAuthSessionStatus` → **refresh token**. `ClientLogon` uses `access_token = refresh token`. Only the token is stored (IndexedDB key `steam:auth`); the password never is.
4. **App info** (PICS): `ClientPICSAccessTokenRequest` + `ClientPICSProductInfoRequest` → text KeyValues with depots, branches and manifest ids.
5. **Depot key**: `ClientGetDepotDecryptionKey` (needs the account to own the app).
6. **Manifest**: `ContentServerDirectory.GetManifestRequestCode` + `GET /depot/<depot>/manifest/<id>/5/<code>` from a CDN server (`GetServersForSteamPipe`). Zip → magic-tagged protobuf sections; file names are AES-256-ECB/CBC encrypted with the depot key.
7. **Chunks**: `GET /depot/<depot>/chunk/<sha1>` → decrypt (AES-256-CBC, IV = ECB-encrypted first block) → VZip (LZMA) or zip → verify size and Adler-32.

Not supported yet: Zstandard chunks (`VSZ`), password-protected beta branches, delta manifests.

**Unverified against the real Steam servers**: Steam may refuse WebSocket connections from a browser origin. *DC → Assets → Test connection to Steam* shows exactly which step fails. `userscript/test/steam-mock.mjs` exercises the whole flow against a fake CM server and CDN built from SteamKit's behaviour.

Agent tools: `steam`, `assets`, `asset`, `assetfetch` (see `protocol.js`). Files are stored in IndexedDB (`sf:<depot>:<manifest>:<path>`), the file lists in `steam:man:<depot>:<manifest>`.

Sources used as reference: [SteamKit2](https://github.com/SteamRE/SteamKit) and [DepotDownloader](https://github.com/SteamRE/DepotDownloader) (both GPL-2.0 / MIT respectively; no code copied, only the protocol behaviour), schemas from [SteamDatabase/Protobufs](https://github.com/SteamDatabase/Protobufs).

## Update: the HTTPS web-API route (default)

Steam closes every WebSocket opened from a browser page (Origin check), so the CM route above can't be used from Arena. `webclient.js` (`SteamWeb`) does the same job over HTTPS through the userscript manager, which has no Origin/CORS limits once Safari's per-site permission for the extension is allowed:

- Login: `IAuthenticationService` (platform type WebBrowser, website `Community`, `Origin: https://steamcommunity.com`), same Guard handling, then `GenerateAccessTokenForApp`.
- `IContentServerDirectoryService/GetServersForSteamPipe` and `GetManifestRequestCode` with the access token.
- CDN manifest and chunks as before.
- **The depot decryption key is the one thing only the CM gives out**, so the user pastes it (SteamDB depot page); the depot and manifest ids also come from SteamDB.

Unverified against the live service: whether `GetManifestRequestCode` accepts a web-audience token. The error text of that call is shown in the Assets tab if it does not.
