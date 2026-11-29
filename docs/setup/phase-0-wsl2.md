# Phase 0 — WSL2 development environment

Goal: a clean Ubuntu (WSL2) environment with Node 24, Corepack/Yarn 4, Docker and
Git, and this repository cloned to `~/projects/IDP`.

State checked on this PC (2026-11-29):

| Item | State |
|---|---|
| WSL | ✅ WSL 2, default distro **Ubuntu 22.04.5** (user `vimukthaheshan`) |
| gcc / g++ / make / python3 | ✅ installed in Ubuntu |
| Node in Ubuntu | ❌ missing — `npm`/`yarn` currently resolve to the **Windows** installs through `/mnt/c/Program Files/nodejs` (this breaks native builds; fixed in step 3) |
| Docker | ⚠️ Docker Desktop installed (WSL2 engine) but not running / not integrated with Ubuntu |
| RAM | ~7.6 GB → needs a memory cap + swap (step 1) |
| Git remote | `https://github.com/heshanmadv/IDP.git` |

Commands marked **PowerShell** run in Windows; **Ubuntu** run in the Ubuntu terminal
(Start menu → *Ubuntu*, or `wsl` in PowerShell).

---

## Step 1 — Give WSL enough memory (PowerShell)

Create `C:\Users\VIMUKTHA HESHAN\.wslconfig`:

```powershell
@'
[wsl2]
memory=5GB
swap=8GB
'@ | Out-File -Encoding ascii "$env:USERPROFILE\.wslconfig"
```

```powershell
wsl --shutdown
```

> WSL and Docker Desktop share this memory. 5 GB leaves ~2.5 GB for Windows;
> the 8 GB swap stops `yarn start` / `yarn build` from being killed when memory runs out.

## Step 2 — Base packages and file-watcher limit (Ubuntu)

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y build-essential python3 git curl ca-certificates unzip
```

Backstage watches many files in dev mode; raise the limit:

```bash
echo "fs.inotify.max_user_watches=524288" | sudo tee /etc/sysctl.d/99-inotify.conf
echo "fs.inotify.max_user_instances=512"  | sudo tee -a /etc/sysctl.d/99-inotify.conf
sudo sysctl --system
```

## Step 3 — Stop Windows Node/Yarn leaking into Ubuntu (Ubuntu)

By default WSL appends the whole Windows `PATH`, so Ubuntu finds the Windows
`npm`/`yarn`. Turn that off and add back only VS Code:

```bash
sudo tee /etc/wsl.conf > /dev/null <<'EOF'
[boot]
systemd=true

[interop]
appendWindowsPath=false
EOF

cat >> ~/.bashrc <<'EOF'

# --- Windows helpers (Windows PATH is not appended, see /etc/wsl.conf) ---
export PATH="$PATH:/mnt/c/Users/VIMUKTHA HESHAN/AppData/Local/Programs/Microsoft VS Code/bin"
alias explorer='/mnt/c/Windows/explorer.exe'
EOF
```

Restart WSL (**PowerShell**):

```powershell
wsl --shutdown
```

Re-open Ubuntu and check — both should print nothing:

```bash
which npm; which yarn
```

## Step 4 — Node 24 LTS with nvm + Corepack (Ubuntu)

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install 24
nvm alias default 24
corepack enable
```

Verify:

```bash
which node      # → /home/vimukthaheshan/.nvm/versions/node/v24.x.x/bin/node
node -v         # → v24.x.x
corepack --version
```

(Yarn 4 is pinned per-project by `create-app` in Phase 1; Corepack downloads it automatically.)

## Step 5 — Git setup (Ubuntu)

```bash
git config --global user.name  "heshanmadv"
git config --global user.email "<your GitHub email>"
git config --global init.defaultBranch main
git config --global core.autocrlf input
# reuse the Windows Git Credential Manager (sign-in pops up in Windows)
git config --global credential.helper "/mnt/c/Program\ Files/Git/mingw64/bin/git-credential-manager.exe"
```

## Step 6 — Move the repository into WSL

1. **PowerShell**, in `C:\Users\VIMUKTHA HESHAN\Desktop\IDP\IDP` — commit & push the plan docs:

   ```powershell
   git add docs
   git commit -m "Add IDP master plan and Phase 0 WSL2 setup guide"
   git push origin main
   ```

2. **Ubuntu** — clone into the Linux file system:

   ```bash
   mkdir -p ~/projects && cd ~/projects
   git clone https://github.com/heshanmadv/IDP.git
   cd IDP && ls docs
   ```

3. From now on work **only** in `~/projects/IDP`. Open it:
   - VS Code: `code .` (install the **WSL** extension in VS Code when prompted)
   - Explorer: `explorer .` → `\\wsl.localhost\Ubuntu\home\vimukthaheshan\projects\IDP`
   - Claude Code: open that `\\wsl.localhost\...` folder as the session folder, or run `claude` inside Ubuntu.

## Step 7 — Docker inside Ubuntu

1. Start **Docker Desktop** (Windows).
2. Settings → **General**: ✅ *Use the WSL 2 based engine*.
3. Settings → **Resources → WSL integration**: ✅ *Enable integration with my default WSL distro* and ✅ **Ubuntu** → *Apply & restart*.
4. **Ubuntu**:

   ```bash
   docker version
   docker run --rm hello-world
   docker compose version
   ```

## Step 8 — GitHub accounts (browser)

1. **Organization** — github.com → *Your organizations* → *New organization* (Free), e.g. `heshanmadv-idp`.
   Repos created by Software Templates will go here.
2. **Personal Access Token (classic)** — Settings → Developer settings → Personal access tokens → *Tokens (classic)* → *Generate new token*:
   scopes `repo`, `workflow`, `read:org`, `read:user`, `user:email`; expiry 90 days.
   Save it in a password manager. **Never commit it and never paste it into chat** —
   in Phase 2/3 it goes into a git-ignored `.env` / `app-config.local.yaml`.
3. The **OAuth App** for "Sign in with GitHub" is created in Phase 3 (needs the local URLs).

---

## ✅ Phase 0 checklist (run in Ubuntu)

```bash
cd ~/projects/IDP
echo "node:   $(node -v)  ($(which node))"
echo "corepack: $(corepack --version)"
echo "gcc:    $(gcc -dumpversion)"
echo "docker: $(docker version --format '{{.Server.Version}}')"
echo "watches: $(cat /proc/sys/fs/inotify/max_user_watches)"
git remote -v
free -h | head -2
```

Expected: Node v24 (24.15+) from `~/.nvm`, Docker server version printed, watches `524288`,
remote `heshanmadv/IDP`, total memory ≈ 5 GB + 8 GB swap.

When all lines look right → **Phase 1: generate Backstage in `~/projects/IDP/portal`.**
