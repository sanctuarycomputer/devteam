# syntax=docker/dockerfile:1.7
# devteam in the cloud: one container that is the owner's dev box. Its only public listener is the
# gateway (gateway.mjs), which lets in a passkey registered when the box is claimed and passes the
# owner to the machine's devteam hub, a terminal on the box's tmux server (where supervisors and
# workers run), and each project at a host of its own. What lasts lives on /data.
#
# It needs a name and a wildcard under it, e.g. box.example.com and *.box.example.com. Each project is
# at <project>.box.example.com: its dashboard and every private view after sign-in, and its public
# pages (what the owner published) at /<artifact>/ for anyone, from the gateway's own copy
# (DEVTEAM_PUBLIC_MAX caps it, in bytes; 500 MB by default). Older releases' addresses (a port number
# or public. in front of the box's name) no longer answer, and nothing redirects them. The wildcard
# certificate covers every project host: no DNS record or certificate to add. A project's host is its
# name, `project` in its settings.md (else its folder's name): a DNS label of a-z, 0-9 and -, not all
# digits, not term, public or www, unique on the box. The terminal has its own host
# (term.box.example.com). Signing in is at box.example.com/auth.
# A session's running dev server gets a name of its own under the same wildcard, cool-tiger.box.example.com,
# behind the owner's session; box.example.com/dev/ lists them. DEVTEAM_PREVIEWS=1 says this image's
# gateway serves them, so the kit prints a link only then.
#
# Render: New > Web Service > this repo (or a fork), Language: Docker, Dockerfile path:
#   cloud/Dockerfile, build context: the repo root. Instance: Pro (4 GB) or larger; a free one
#   sleeps, and sleeping stops every agent. Auto-Deploy: Off; the box deploys at each minor (vX.Y.0)
#   instead (.github/workflows/box-deploy.yml, with the service's Deploy Hook as the secret
#   RENDER_DEPLOY_HOOK of the GitHub environment "box", never a repo secret, and that environment
#   accepting only v* tags, with no approval step: each minor deploys by itself, the owner's
#   choice, and a patch lands in place; the README's "deploy gate" says why. Agents share the owner's gh
#   login, so this raises the bar and isn't a hard boundary). A deploy restarts the box; each
#   supervisor that was running comes back at boot (box-recover, ~/.box/recover.log), and brings back its
#   fleet; the operator (window 0) checks it, and notes what couldn't start in ~/operator/NOTES.md. Disk: mounted at /data. Health check path: /healthz. Environment: DEVTEAM_PUBLIC_URL=https://box.example.com. Custom domains:
#   box.example.com and *.box.example.com, with every DNS record Render lists for them (a wildcard
#   needs its own name pointed at Render too, plus the _acme-challenge and _cf-custom-hostname
#   CNAMEs; remove any AAAA records). Best on a domain used for nothing else, or if Render won't
#   take a wildcard under a subdomain: example.com and *.example.com. The *.onrender.com address is refused:
#   the box answers only on its own names. Then deploy: the log prints the claim link,
#   https://box.example.com/auth/claim#<token>, good for a day (after that, a restart prints a new one).
# fly.io: fly launch --no-deploy --dockerfile cloud/Dockerfile --internal-port 8080; in fly.toml
#   set auto_stop_machines = "off", min_machines_running = 1, [env] DEVTEAM_PUBLIC_URL, and
#   [mounts] source = "data", destination = "/data"; fly volumes create data; fly certs add for
#   both names; fly deploy.
# Lost every passkey: in a shell on the box as root (Render's Shell tab, fly ssh console), run
#   devteam-reclaim, which prints a new claim link (as another user, setpriv fails: use root).
FROM node:22-bookworm-slim@sha256:5ec23b7c622b00547753bc6ffd78085dd868a68aeb41c8e0a1418f033e13d96d

ENV LANG=C.UTF-8 SHELL=/bin/bash DISABLE_AUTOUPDATER=1 MISE_YES=1 DEVTEAM_PREVIEWS=1 DEVTEAM_PROJECT_HOSTS=1

RUN printf 'Acquire::Retries "5";\n' > /etc/apt/apt.conf.d/80-retries \
 && apt-get update \
 && apt-get install -y --no-install-recommends git tmux tini curl ca-certificates gnupg openssh-client procps less vim-tiny jq unzip build-essential python3 \
 && rm -rf /var/lib/apt/lists/*

# A general-purpose dev machine, like the owner's Mac, without a container per project. Everything
# outside /data resets on a deploy, so only what needs root lives here: system libraries, and things
# worth having prebuilt. Languages and their versions are per project, with mise, on the disk.
# Postgres 14, 16 and 17 with pgvector, as on the owner's Mac; `box-pg` runs a server of any of them.
RUN curl -fsSL --retry 5 --retry-all-errors https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/keyrings/pgdg.asc \
 && echo "deb [signed-by=/usr/share/keyrings/pgdg.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends postgresql-common \
 && sed -i 's/^#\?create_main_cluster.*/create_main_cluster = false/' /etc/postgresql-common/createcluster.conf \
 && apt-get install -y --no-install-recommends \
      postgresql-14 postgresql-16 postgresql-17 postgresql-14-pgvector postgresql-16-pgvector postgresql-17-pgvector libpq-dev \
      redis-server sqlite3 \
      pkg-config autoconf automake libtool bison flex re2c cmake ninja-build \
      libssl-dev libyaml-dev zlib1g-dev libffi-dev libreadline-dev libgmp-dev libncurses-dev libbz2-dev liblzma-dev \
      libsqlite3-dev default-libmysqlclient-dev libxml2-dev libxslt1-dev libcurl4-openssl-dev uuid-dev libicu-dev \
      libvips-dev libjpeg-dev libpng-dev libwebp-dev libcairo2-dev libpango1.0-dev libgif-dev librsvg2-dev libgomp1 libopenblas-dev \
      ffmpeg imagemagick ghostscript poppler-utils tesseract-ocr pandoc \
      chromium chromium-driver fonts-liberation libasound2 libatk-bridge2.0-0 libatk1.0-0 libatspi2.0-0 libcups2 libdrm2 libgbm1 libnspr4 libnss3 libxcomposite1 libxdamage1 libxfixes3 libxkbcommon0 libxrandr2 \
      watchman inotify-tools ripgrep fd-find tree htop file zip rsync wget lsof dnsutils netcat-openbsd iputils-ping nano \
 && rm -rf /var/lib/apt/lists/*

# The box's tools, each pinned only in the ARGs just above the layer that installs it. Bumped by
# `devteam.mjs box-pins bump` at each minor (or by hand), and redeployed with it.
#   Names: <TOOL>_VERSION, and for a downloaded binary <TOOL>_SHA256_X86_64 and <TOOL>_SHA256_AARCH64
#   (the release's published sha256 for each arch); for an agent from npm <TOOL>_SHA512, and its build's
#   <TOOL>_SHA512_X86_64 and <TOOL>_SHA512_AARCH64 (npm's integrity). One ARG per line, the value unquoted, in that
#   order, right above the tool's RUN; no version or sum is written anywhere else in this file, but in
#   the list of packages ccswap comes with (box-pins refuses a tool's pin that equals one of those).
#   To hold a tool back, put a line `# hold: <reason>` right above its _VERSION ARG: box-pins check
#   reports it held, and bump leaves it alone. (A Dockerfile comment is a whole line, never the end of one.)
#   A changed ARG rebuilds its layer and every one after it, so the tools come after the apt layers,
#   the least often bumped first and Claude Code last.

# ttyd, the web terminal
ARG TTYD_VERSION=1.7.7
ARG TTYD_SHA256_X86_64=8a217c968aba172e0dbf3f34447218dc015bc4d5e59bf51db2f2cd12b7be4f55
ARG TTYD_SHA256_AARCH64=b38acadd89d1d396a0f5649aa52c539edbad07f4bc7348b27b4f4b7219dd4165
RUN case "$(uname -m)" in \
      x86_64) sum=$TTYD_SHA256_X86_64 ;; \
      aarch64) sum=$TTYD_SHA256_AARCH64 ;; \
      *) echo "no ttyd for $(uname -m)" >&2; exit 1 ;; \
    esac \
 && curl -fsSL --retry 5 --retry-all-errors -o /usr/local/bin/ttyd "https://github.com/tsl0922/ttyd/releases/download/$TTYD_VERSION/ttyd.$(uname -m)" \
 && echo "$sum  /usr/local/bin/ttyd" | sha256sum -c - && chmod 755 /usr/local/bin/ttyd

# gh, from its release tarball (only the binary; the image has no man). /usr/bin/gh stays, as a
# link: `gh auth setup-git` wrote that path into ~/.gitconfig's credential helper, on the volume.
ARG GH_VERSION=2.108.0
ARG GH_SHA256_X86_64=09e70fd99387e52be0194131aafbac111d3404970ccc0a936f77654bba5f691e
ARG GH_SHA256_AARCH64=46bb1b078dc84ce817b6a14dc1eeb3e1d7c7e6c16f61a84b73ed8a2f4466df02
RUN case "$(uname -m)" in \
      x86_64) arch=amd64; sum=$GH_SHA256_X86_64 ;; \
      aarch64) arch=arm64; sum=$GH_SHA256_AARCH64 ;; \
      *) echo "no gh for $(uname -m)" >&2; exit 1 ;; \
    esac \
 && curl -fsSL --retry 5 --retry-all-errors -o /tmp/gh.tgz "https://github.com/cli/cli/releases/download/v$GH_VERSION/gh_${GH_VERSION}_linux_$arch.tar.gz" \
 && echo "$sum  /tmp/gh.tgz" | sha256sum -c - \
 && tar -xzf /tmp/gh.tgz --no-same-owner -C /usr/local --strip-components=1 "gh_${GH_VERSION}_linux_$arch/bin/gh" && rm /tmp/gh.tgz \
 && chmod 755 /usr/local/bin/gh && ln -sf /usr/local/bin/gh /usr/bin/gh

# mise, for the toolchains a repo pins (.tool-versions, .mise.toml); its installs land in $HOME, on the volume
# hold: mise v2026.11.8's stricter npm trust check refuses vercel@65.16.0 (no-downgrade on @vercel/*), breaking the box's mise install
ARG MISE_VERSION=v2026.10.17
ARG MISE_SHA256_X86_64=fe6dd17e68e09682b31d2e7bb7bb755d22636ac1af5d94621e300f2ca9e9fe8a
ARG MISE_SHA256_AARCH64=e90904144ba4377c5fbe385f429830282c68f3b4f9c690bf6c5a2ae9b74a809b
RUN case "$(uname -m)" in \
      x86_64) arch=x64; sum=$MISE_SHA256_X86_64 ;; \
      aarch64) arch=arm64; sum=$MISE_SHA256_AARCH64 ;; \
      *) echo "no mise for $(uname -m)" >&2; exit 1 ;; \
    esac \
 && curl -fsSL --retry 5 --retry-all-errors -o /usr/local/bin/mise "https://github.com/jdx/mise/releases/download/$MISE_VERSION/mise-$MISE_VERSION-linux-$arch" \
 && echo "$sum  /usr/local/bin/mise" | sha256sum -c - && chmod 755 /usr/local/bin/mise

# uv, which brings claude-swap the Python 3.12 it needs (Debian's is older)
ARG UV_VERSION=0.14.0
ARG UV_SHA256_X86_64=5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9
ARG UV_SHA256_AARCH64=8c02faed8eca1fba99194a9ee56c4795ff78d894bb28559cc2898257d7a88fef
RUN case "$(uname -m)" in \
      x86_64) sum=$UV_SHA256_X86_64 ;; \
      aarch64) sum=$UV_SHA256_AARCH64 ;; \
      *) echo "no uv for $(uname -m)" >&2; exit 1 ;; \
    esac \
 && curl -fsSL --retry 5 --retry-all-errors -o /tmp/uv.tgz "https://github.com/astral-sh/uv/releases/download/$UV_VERSION/uv-$(uname -m)-unknown-linux-gnu.tar.gz" \
 && echo "$sum  /tmp/uv.tgz" | sha256sum -c - && tar -xzf /tmp/uv.tgz -C /usr/local/bin --strip-components=1 && rm /tmp/uv.tgz

# claude-swap: with it devteam rotates this box's Claude accounts on its own; its logins land in $HOME, on the volume.
# Its programs go to a folder off the PATH: cswap and claude-swap on the PATH are the launcher below.
ARG CLAUDE_SWAP_VERSION=1.9.0
RUN UV_NO_CACHE=1 UV_PYTHON_INSTALL_DIR=/opt/uv/python UV_TOOL_DIR=/opt/uv/tools UV_TOOL_BIN_DIR=/opt/claude-swap/bin uv tool install --python 3.12 "claude-swap==$CLAUDE_SWAP_VERSION" \
 && chmod -R a+rX /opt/uv /opt/claude-swap

# ccswap, a fork of claude-swap that also knows other harnesses' accounts, over the same folder of logins.
# It holds nothing until ~/.devteam/accounts-tool says so (the launcher below). Installed with every
# package at a version and sha256 that were read, so a new version needs its own list here, made again:
# with the old one the build fails.
# hold: a release may hold logins only once someone has read it and seen it read a login again before writing it, refuse a redirect to another host, set aside a login it can't verify, and save a renewed one when stopped
ARG CCSWAP_VERSION=1.14.0
RUN <<'EOF'
set -e
export UV_NO_CACHE=1
cat > /tmp/ccswap.txt <<REQS
ccswap==$CCSWAP_VERSION --hash=sha256:56b010bfda087a93c8df9ce9c0667d984d16eced055cc1ddfc0d7657f77efe28 --hash=sha256:dfcd8e6925191349e02580a3d13150e694c858b8cf1c93b56a27e35e075923e0
linkify-it-py==2.2.3 --hash=sha256:6f559c39c0a40dcb935f3b1e98c7ee6c82d9f1fe6da4d17bdc7be6276b1a647f --hash=sha256:a0b0f5a80780d0898e414976c3f1aebba64247f2cdcefaa3f9565a8e1af7a767
markdown-it-py==4.4.0 --hash=sha256:54aabf22be5c222fb6267aa11bed4c616658c7cee1ba0dc9bd87a1e3258395ad --hash=sha256:fd3818d620986c906b06e15cd8d2013a55fe58c948ce1fe6f2ebf926145a0503
mdit-py-plugins==0.8.0 --hash=sha256:7a6e8cfb7e01906ea60ac6d81b2375090a06e32484fcf2f6aa55dd56b00c3c26 --hash=sha256:f8a0ef23a46fd7f647512f9df77b66aefeabd9909ac0fa384ccfa5619c06f31d
mdurl==0.1.2 --hash=sha256:84008a41e51615a49fc9966191ff91509e3c40b939176e643fd50a5c2196b8f8 --hash=sha256:bb413d29f5eea38f31dd4754dd7377d4465116fb207585f97bf925588687c1ba
platformdirs==4.16.0 --hash=sha256:95b650a05a7ff99a7b1dc618e19ae3fd4711431d0bd42fef3ece7d4014b6a2ef --hash=sha256:b1e850499b77dd0c1d949a34c72f54efa964c59e66eb94bcc9ea05ceeb33dc18
pygments==2.21.1 --hash=sha256:25abec17e464ad42ce80606a0f2f9d9097c59868e168ec41f28620c1d74f15e6 --hash=sha256:53c6f74de0141a082ac434e208b3f467b4698804b75b40e5e1570f331b04243d
rich==15.0.0 --hash=sha256:33bd4ef74232fb73fe9279a257718407f169c09b78a87ad3d296f548e27de0bb --hash=sha256:edd07a4824c6b40189fb7ac9bc4c52536e9780fbbfbddf6f1e2502c31b068c36
textual==8.2.8 --hash=sha256:267375fd402dc8d981457212efa71f0e3365fd17bba144ba9bb3ed7563cb374a --hash=sha256:3f106a9fbc73e39dd266c9712432087de78a6d644084c7c241d6a25c3169115b
truststore==0.10.5 --hash=sha256:30d36967ccaded5cbb38d602c433f53600036c79d502f4533a49b60a03bbefcd --hash=sha256:9aaaedaefaf06d8b206278cf8b5012bc897f485a874503501e12d776df78951c
typing-extensions==4.16.0 --hash=sha256:481caa481374e813c1b176ada14e97f1f67a4539ce9cfeb3f350d78d6370c2e8 --hash=sha256:dc983d19a509c94dba722ee6abd33940f7c05a89e243c47e907eb4db6f1a43e5
REQS
UV_PYTHON_INSTALL_DIR=/opt/uv/python uv venv --python 3.12 /opt/ccswap
uv pip install --python /opt/ccswap/bin/python --require-hashes -r /tmp/ccswap.txt
rm /tmp/ccswap.txt
chmod -R a+rX /opt/uv /opt/ccswap
ln -s /opt/ccswap/bin/ccswap /usr/local/bin/ccswap
EOF
# a person typing ccswap itself sends no usage data either
ENV CCSWAP_TELEMETRY=0

# cswap and claude-swap: one launcher, so every kit on the box (whatever its version), the boot and a
# person use the one tool that holds the accounts. ~/.devteam/accounts-tool names it: ccswap; or moving,
# while a move between the two is under way (for five minutes at most, so a move that died blocks nothing
# for longer); no file, or anything else, is claude-swap. It becomes the tool (exec), so a time limit's
# kill and the exit code are the tool's own. ccswap lists every harness's accounts, and the kits read
# Claude's alone, so exactly `list --json` asks for those; the rest goes through as typed.
COPY --chmod=755 <<'EOF' /usr/local/bin/cswap
#!/bin/sh
switch=${HOME:-}/.devteam/accounts-tool
tool=
if [ -f "$switch" ]; then { read -r tool < "$switch"; } 2>/dev/null; fi
case $tool in
  moving)
    written=$(/usr/bin/stat -L -c %Y "$switch" 2>/dev/null) || written=0
    age=$(( $(/usr/bin/date +%s) - written ))
    if [ "$age" -ge 0 ] && [ "$age" -lt 300 ]; then
      echo "cswap: the accounts are moving from one tool to the other; try again in a few minutes" >&2
      exit 1
    fi ;;
  ccswap)
    export CCSWAP_TELEMETRY=0
    if [ "$#" -eq 2 ] && [ "$1" = list ] && [ "$2" = --json ]; then set -- list --json --provider claude; fi
    exec /opt/ccswap/bin/ccswap "$@" ;;
esac
exec /opt/claude-swap/bin/cswap "$@"
EOF
RUN ln -s cswap /usr/local/bin/claude-swap

# The agents that come from npm. Each is two packages, its own and the build for this machine, and each is
# checked against its sha512 (npm's integrity, in the ARGs) before it is unpacked where npm would put it.
# Neither npm nor a package's install script runs, so nothing unchecked is fetched and no cache is left.
COPY --chmod=755 <<'EOF' /usr/local/sbin/npm-agent
#!/bin/sh
# npm-agent <package> <version> <its sha512> <its build's sha512 for x86_64> <for aarch64>
set -eu
umask 022
fail() { echo "npm-agent: $*" >&2; exit 1; }
[ $# -eq 5 ] || fail "a package, its version and three sums, not $# arguments"
for a; do [ -n "$a" ] || fail "$1: its version or a sum is empty"; done
pkg=$1 name=${1##*/}
case "$(uname -m)" in
  x86_64) arch=x64 sum=$4 ;;
  aarch64) arch=arm64 sum=$5 ;;
  *) fail "no $pkg for $(uname -m)" ;;
esac
# Codex's builds are versions of its one package; the others' are packages of their own
case $pkg in
  @openai/codex) build=$pkg/-/$name-$2-linux-$arch.tgz ;;
  *) build=$pkg-linux-$arch/-/$name-linux-$arch-$2.tgz ;;
esac
to=/usr/local/lib/node_modules/$pkg
get() { # <path at the registry> <sha512> <folder>
  curl -fsSL --retry 5 --retry-all-errors -o /tmp/npm-agent.tgz "https://registry.npmjs.org/$1"
  got=sha512-$(openssl dgst -sha512 -binary /tmp/npm-agent.tgz | openssl base64 -A)
  [ "$got" = "$2" ] || fail "$1 is $got, not $2"
  mkdir -p "$3"
  tar -xzf /tmp/npm-agent.tgz --no-same-owner -C "$3" --strip-components=1
  rm /tmp/npm-agent.tgz
}
get "$pkg/-/$name-$2.tgz" "$3" "$to"
needs=$(jq -r '.dependencies // {} | keys | join(" ")' "$to/package.json")
[ -z "$needs" ] || fail "$pkg now needs $needs, which nothing here checks"
get "$build" "$sum" "$to/node_modules/$pkg-linux-$arch"
chmod -R a+rX "$to"
EOF

# OpenCode. Its program is the build's, put in place as its install script would.
# Its own update check is off (it couldn't write here anyway), as Claude Code's and Codex's are.
ARG OPENCODE_VERSION=2.7.0
ARG OPENCODE_SHA512=sha512-tPsF4X3FBAcdcfKIanxLFDG8xv7N+zbMDErWo1/U+EqgKrwxbj5bF9km0MY4Rhe+RvUk26TBXRtGe/D4vq2AEA==
ARG OPENCODE_SHA512_X86_64=sha512-BHQKQLSCXRDZwDoc1A1UpOoV/G1bvv8K0RZC9pOqJHyQ6P+O2qnbSdr7UyVRCDfpTS8MO8+KgfdbZYcgvjscZA==
ARG OPENCODE_SHA512_AARCH64=sha512-eBvKcAnEAWRGr+ZSanx7tPklWrtmvP5qjhWLMGrUeLm3uh11WUHJyjyXf7m2CU2VS4WwH9zIRpyzyU46khqnJw==
RUN npm-agent @opencode/cli "$OPENCODE_VERSION" "$OPENCODE_SHA512" "$OPENCODE_SHA512_X86_64" "$OPENCODE_SHA512_AARCH64" \
 && cd /usr/local/lib/node_modules/@opencode/cli && mv -f node_modules/@opencode/cli-linux-*/bin/opencode bin/opencode.exe && rm -r node_modules \
 && chmod 755 bin/opencode.exe && ln -s ../lib/node_modules/@opencode/cli/bin/opencode.exe /usr/local/bin/opencode && ln -s opencode /usr/local/bin/opencode2
ENV OPENCODE_DISABLE_AUTOUPDATE=1

# Codex. Its update switches are in the machine's own config, under any a person sets in ~/.codex. The
# background server it would start has an updater with no switch that takes, so that server is off too.
ARG CODEX_VERSION=0.180.0
ARG CODEX_SHA512=sha512-zzTQhaseqFwVMeOSQmZEsNfdB/WfNwntpu2AQ9LBpolgdCPJswsdPSbjqT4e4jzrUjM/bcNyCtzoVEfk3UUNXA==
ARG CODEX_SHA512_X86_64=sha512-J4NDVus5omTCK+onN+a8KFUcXmP2ddc3FB/FPikrGQfIU5eJyMZ/5gu5bvp49+9pbbvx2YwO6VDMqmT+arcyQg==
ARG CODEX_SHA512_AARCH64=sha512-8biBqj5XLrjfB1PKB5/WlZjKUGhQ8koRBVi5CIRwg97ZXlcd039vizJ3gOfr/3z/0sUaI+9Rx8GVEtS+fsQ5sA==
RUN npm-agent @openai/codex "$CODEX_VERSION" "$CODEX_SHA512" "$CODEX_SHA512_X86_64" "$CODEX_SHA512_AARCH64" \
 && chmod 755 /usr/local/lib/node_modules/@openai/codex/bin/codex.js && ln -s ../lib/node_modules/@openai/codex/bin/codex.js /usr/local/bin/codex
# the folder first, as /opt/devteam's below: a builder may give one COPY creates the file's own mode
RUN install -d -m 755 /etc/codex
COPY --chmod=644 <<'EOF' /etc/codex/config.toml
check_for_update_on_startup = false

[features]
in_app_updates = false
daemon_auto_start = false
EOF

# Claude Code (its own updater can't write to /usr/local), its program put in place as OpenCode's is
ARG CLAUDE_CODE_VERSION=2.1.358
ARG CLAUDE_CODE_SHA512=sha512-vOhjx8df1dHH0dG1bIX7ww+xQaYmbZYbAgwHYNZzLPq78/iDfGthO9tBUbtu2sSuLacgtzAUTRrjlXWq/KfX6A==
ARG CLAUDE_CODE_SHA512_X86_64=sha512-hJzq7K+oWwLZAe6VlpCAvk2WE3ZQKybzSveBE3a+9VD5ICQHkoc+J5wu1aiabJuTafMImHES9i9CQYI6LfF1KA==
ARG CLAUDE_CODE_SHA512_AARCH64=sha512-Ygp6cwBQruDgABJMGuNqU9vzBke06TY2XnS6TWr+7LgQfiKSBwqrrTFmKCICdVQRZIw1+Z8OToxAMqvUq+caEg==
RUN npm-agent @anthropic-ai/claude-code "$CLAUDE_CODE_VERSION" "$CLAUDE_CODE_SHA512" "$CLAUDE_CODE_SHA512_X86_64" "$CLAUDE_CODE_SHA512_AARCH64" \
 && cd /usr/local/lib/node_modules/@anthropic-ai/claude-code && ln -f node_modules/@anthropic-ai/claude-code-linux-*/claude bin/claude.exe \
 && chmod 755 bin/claude.exe && ln -s ../lib/node_modules/@anthropic-ai/claude-code/bin/claude.exe /usr/local/bin/claude

# Two users. dev is the owner at the terminal, and every agent: home on the volume. gw runs only
# the gateway and alone can read its passkeys and sessions, so no agent can add itself a way in.
RUN usermod -l dev -d /data/home node && groupmod -n dev node \
 && groupadd --system --gid 990 gw && useradd --system --uid 990 --gid 990 --home-dir /data/gateway --shell /usr/sbin/nologin gw

# What the gateway serves, root's and read-only: an agent can change a checkout or take a port, not these.
# Its folder made first, and its modes set after: a builder may give a folder COPY creates the
# file's own mode (Render's did, so the gateway's user couldn't reach its own file).
RUN install -d -m 755 /opt/devteam
COPY --chmod=644 cloud/gateway.mjs /opt/devteam/gateway.mjs
# Its modules, beside it as the entry imports them (./gateway/<module>.mjs); the chmod -R below makes
# the folder 755, so the gateway's user can reach them.
COPY --chmod=644 cloud/gateway/ /opt/devteam/gateway/
# The kit, whole (it reads its schema beside it), as of the minor this image was built for:
# box-deploy.yml deploys at each minor, so a repo's kit can be newer than this one, or older. The box's
# own commands (box-status, box-tell, box-alert, box-thread, box-recover) run /opt/devteam/cli.mjs (the
# stamp's verified install, else this kit: see the end) against every repo, and need it to be neither: what a repo says about itself comes from that repo's own kit (its help, hello,
# questions, settings, recover), and this one only reads tmux and the plain files a kit leaves. A
# repo on a kit that would start its supervisor without the kit's guards (any before v0.102.0) is not started.
COPY docs/devteam /opt/devteam/kit
RUN ttyd -d 0 -i lo -p 17681 true & p=$!; sleep 1; curl -fsS --compressed -o /opt/devteam/ttyd.html http://127.0.0.1:17681/; r=$?; kill $p; [ $r = 0 ] && grep -q xterm /opt/devteam/ttyd.html \
 && rm -rf /opt/devteam/kit/project /opt/devteam/kit/run \
 && chown -R root:root /opt/devteam && chmod -R u=rwX,go=rX /opt/devteam

# Under tini, as root only to set up /data, then the gateway, and only once it holds the public
# port, dev's side: dev's shells read files any agent can write, and nothing of dev's may get the
# port first. If the gateway stops, the box restarts. A stop (a deploy) closes the tmux server
# first, so agents get a hangup, not a kill.
COPY --chmod=755 <<'EOF' /usr/local/bin/devteam-box
#!/bin/sh
# Every step says so, on both streams, so a boot that fails names where. A failed boot then waits
# (DEVTEAM_BOX_HOLD_SECONDS) so the platform can still show its log and open a shell.
say() { echo "box: $*"; echo "box(stderr): $*" >&2; }
step=start
say "boot: $(date -u +%FT%TZ) pid=$$"
report() {
  rc=$?
  [ "$rc" != 0 ] || exit 0
  say "BOOT FAILED at step '$step' (exit $rc); holding ${DEVTEAM_BOX_HOLD_SECONDS:-900}s so a shell can look"
  diagnose
  sleep "${DEVTEAM_BOX_HOLD_SECONDS:-900}"
  exit "$rc"
}
diagnose() {
  say "id: $(id 2>&1)"
  say "kernel: $(uname -srm 2>&1)"
  say "limits: $(grep -E '^(CapEff|CapBnd|NoNewPrivs|Seccomp):' /proc/self/status 2>&1 | tr -s '\t\n' ' ')"
  say "data: $(ls -ld /data /data/home /data/gateway /data/uploads 2>&1 | tr '\n' ';')"
  say "mount: $(grep ' /data ' /proc/mounts 2>&1)"
  say "space: $(df -h /data 2>&1 | tail -1)"
  say "port: ${PORT:-unset}; public url: ${DEVTEAM_PUBLIC_URL:-unset}; node: $(/usr/local/bin/node --version 2>&1)"
  say "env names: $(awk 'BEGIN{for(k in ENVIRON)print k}' | sort | tr '\n' ' ')"   # a value can run over lines, and env would print them
  say "gateway files: $(ls -ld /opt/devteam /opt/devteam/* 2>&1 | tr '\n' ';')"
}
# Whether a process lives, without signalling it: a platform may give root no CAP_KILL (Render
# doesn't), and then kill -0 on another user's process fails though it runs.
alive() { [ -r "/proc/$1/status" ] && ! grep -q '^State:[[:space:]]*Z' "/proc/$1/status"; }
# Says what a step's check printed, and fails the step if the check did.
check() { what=$1; shift; rc=0; out=$("$@" 2>&1) || rc=$?; say "$what: $out"; return "$rc"; }
trap report EXIT
set -eu
diagnose
step='make /data'
mkdir -p /data/home /data/gateway
[ "$(stat -c %U /data/home)" = dev ] || chown dev:dev /data/home
chown -R gw:gw /data/gateway
chmod 700 /data/gateway
# Files the owner drops on the terminal: the gateway writes them, dev (the owner's shells and every
# agent) can only read. setgid, so what gw makes in here is dev's group without gw being in it.
[ ! -L /data/uploads ] || rm -f /data/uploads
mkdir -p /data/uploads
chown gw:dev /data/uploads
chmod 2750 /data/uploads
as_gw() { setpriv --reuid=gw --regid=gw --init-groups env HOME=/data/gateway DEVTEAM_GATEWAY_DIR=/data/gateway "$@"; }
# mise's shims first for dev alone: root and gw must never search a folder an agent can write to
as_dev() { setpriv --reuid=dev --regid=dev --init-groups env -u DEVTEAM_CLAIM_TOKEN HOME=/data/home PATH="/data/home/.local/share/mise/shims:$PATH" "$@"; }
step='drop to gw'
check 'as gw' as_gw id
step='drop to dev'
check 'as dev' as_dev id
# The owner's threads with the operator: the gateway signs each press it passes to the hub, and the
# hub (dev's, as every agent is) checks it against the public half, put where only root can write.
# Without it the hub takes no thread press on this box; nothing else stops.
step='the gateway key for threads'
rm -f /etc/devteam/thread-key.pub
install -d -o root -g root -m 755 /etc/devteam
if as_gw /usr/local/bin/node /opt/devteam/gateway.mjs thread-key > /etc/devteam/thread-key.pub.new && grep -q 'BEGIN PUBLIC KEY' /etc/devteam/thread-key.pub.new; then
  chown root:root /etc/devteam/thread-key.pub.new && chmod 644 /etc/devteam/thread-key.pub.new && mv -f /etc/devteam/thread-key.pub.new /etc/devteam/thread-key.pub
else
  rm -f /etc/devteam/thread-key.pub.new; say "no gateway key for threads: the hub takes no thread press on this boot"
fi
step='start the gateway'
say "starting the gateway on ${PORT:-8080}"
# not through as_gw: a function sent to the background is a subshell, and $! would be root's
setpriv --reuid=gw --regid=gw --init-groups env HOME=/data/gateway DEVTEAM_GATEWAY_DIR=/data/gateway /usr/local/bin/node /opt/devteam/gateway.mjs serve &
gw=$!
step='wait for the gateway'
until curl -fsS -o /dev/null "http://127.0.0.1:${PORT:-8080}/healthz" 2>/dev/null; do
  if ! alive "$gw"; then
    rc=0; wait "$gw" || rc=$?
    say "the gateway exited with $rc before answering"
    exit 1
  fi
  sleep 0.2
done
say "gateway answers; starting dev's side"
# The boot is over, and so is the hold: agents would outlive the gateway, and one could take the port.
trap - EXIT
install -d -o dev -g dev -m 2775 /var/run/postgresql
as_dev /usr/local/bin/devteam-dev >/dev/null 2>&1 &   # not the platform's log: no agent can write a fake claim link there
# each user stops its own (root may not signal theirs). The mark first: dev's minute loop then
# takes the server going for the stop it is, and brings nothing back.
trap 'say "stopping"; as_dev touch /data/home/.box/stopping 2>/dev/null; as_dev DEVTEAM_ALLOW_KILL_SERVER=1 tmux kill-server 2>/dev/null || true; sleep 2; as_gw kill -TERM "$gw" 2>/dev/null || true; exit 0' TERM INT
say "up"
rc=0; wait "$gw" || rc=$?
say "the gateway exited with $rc; the box stops"
exit "$rc"
EOF

# box-pg [major]: this box's `brew services start postgresql@N`. One server per major version, on
# the disk, trusting whoever is on the box: 17 on the default port (so postgres:/// just works),
# the others on 5400 + major (5416, 5414). Safe to run again.
COPY --chmod=644 docs/devteam/process/operator.md /opt/devteam/
# The operator's commands (operator.md): the image's kit, for every repo in ~/code and any other the
# machine has recorded. box-recover brings back what was up before a restart (the list devteam-dev
# keeps), each repo by its own kit's recover, in tmux session home as sup-<repo>.
# tmux, for everyone on the box: Debian's behind two guards, since every supervisor, worker, dashboard
# and the operator live on one tmux server. The guard is /usr/bin/tmux itself, with Debian's binary
# diverted to /usr/bin/tmux.distrib (dpkg-divert, so an upgrade keeps it there): an absolute
# /usr/bin/tmux, or an exec with no PATH (glibc and node fall back to /usr/bin), reaches the guard too.
# (a) A caller that set TMUX_TMPDIR, and named no -S or -L, gets the private server it meant: in a
# pane, $TMUX would otherwise win, and the call would reach the box's server. (b) kill-server aimed at
# the box's server (dev's default socket, the one the boot and the terminal use) is refused: on
# 2026-11-16, twice, a test's kill-server, meant for a server of its own, ran in a pane and stopped the
# whole box. DEVTEAM_ALLOW_KILL_SERVER=1 lets a deliberate one through (the box's own stop does). The
# socket is worked out as tmux does: -S; -L under the tmpdir; $TMUX; default. kill-server counts as the
# command first, after a ;, and anywhere after a command that is handed one as a word (if-shell,
# confirm-before, set-hook, display-menu, choose-tree, command-prompt, bind-key, source-file). Not
# caught: kill-session, kill-server typed at tmux's : prompt or inside a file source-file reads, or a
# tmux earlier on PATH than this one (a mise or project install). (c) A TMUX_TMPDIR that is set (empty
# included) but is no directory, with no -S, is refused whatever the command but a lone -V: tmux may
# then fall back to /tmp, the box's server. On 2026-11-22, twice, a test's cleanup listed and killed "its" sessions through a private
# TMUX_TMPDIR whose folder was already gone, and ended every session on the box.
# Everything else goes straight to tmux, arguments untouched: every tmux call the kit makes runs this.
RUN dpkg-divert --local --rename --divert /usr/bin/tmux.distrib --add /usr/bin/tmux
COPY --chmod=755 <<'EOF' /usr/bin/tmux
#!/bin/sh
s='' l='' w='' o=1 k='' at='' any=''
for a do
  case $w in S) s=$a; w=; continue ;; L) l=$a; w=; continue ;; x) w=; continue ;; esac
  if [ -n "$o" ]; then
    case $a in
      --) o='' at=1; continue ;;
      -?*) r=${a#-}
        while [ -n "$r" ]; do
          c=${r%"${r#?}"}; r=${r#?}
          case $c in S|L|c|f|T) case $c$r in S?*) s=$r ;; L?*) l=$r ;; S|L) w=$c ;; ?) w=x ;; esac; r= ;; esac
        done
        continue ;;
    esac
    o='' at=1
  fi
  # a command's name: the first word, the first after a ; (not send-keys' text, a target), and any
  # word up to the next ; once a command that takes a command as a word has come (if-shell,
  # confirm-before, set-hook, a menu, a prompt, a binding, source-file)
  if [ -n "$any" ]; then case $a in *kill-ser*) k=1 ;; esac
  elif [ -n "$at" ]; then
    case $a in
      kill-ser|kill-serv|kill-serve|kill-server|kill-ser\;|kill-serv\;|kill-serve\;|kill-server\;) k=1 ;;
      if|if-*|confirm|confirm-*|set-hook|hook|display-menu|menu|choose-*|command-prompt|bind|bind-key|source|source-file) any=1 ;;
    esac
  fi
  case $a in *\;) at=1 any= ;; *) at= ;; esac
done
if [ -n "${TMUX_TMPDIR+x}" ] && [ -z "$s" ] && [ ! -d "$TMUX_TMPDIR" ] && ! { [ "$#" -eq 1 ] && [ "$1" = -V ]; }; then
  echo "tmux: refused: TMUX_TMPDIR ($TMUX_TMPDIR) is not a directory, so tmux may use the box's server; use tmux -S <socket> …" >&2
  exit 1
fi
if [ -n "$TMUX_TMPDIR" ] && [ -n "$TMUX" ] && [ -z "$s$l" ]; then
  case ${TMUX%%,*} in "${TMUX_TMPDIR%/}"/*) ;; *) unset TMUX TMUX_PANE ;; esac
fi
if [ -n "$k" ] && [ "$DEVTEAM_ALLOW_KILL_SERVER" != 1 ]; then
  d=${TMUX_TMPDIR:-/tmp}/tmux-$(id -u)
  if [ -n "$s" ]; then t=$s; elif [ -n "$l" ]; then t=$d/$l; elif [ -n "${TMUX%%,*}" ]; then t=${TMUX%%,*}; else t=$d/default; fi
  box=/tmp/tmux-$(id -u dev 2>/dev/null)/default
  if [ "$t" = "$box" ] || [ "$t" -ef "$box" ]; then
    echo "tmux: kill-server refused: this would stop every supervisor on the box; use a private server: tmux -S <socket> …" >&2
    exit 1
  fi
fi
exec /usr/bin/tmux.distrib "$@"
EOF
RUN [ -x /usr/bin/tmux.distrib ] && grep -q 'kill-server refused' /usr/bin/tmux && [ "$(command -v tmux)" = /usr/bin/tmux ] && [ "$(su -l -s /bin/sh -c 'command -v tmux' dev 2>/dev/null)" = /usr/bin/tmux ] && [ "$(env -i /bin/sh -c 'command -v tmux')" = /usr/bin/tmux ] && tmux -V
# Tap ☰ at the left of tmux's status bar: scroll, and every window on the box, each a tap away. A phone
# can't fit every tab in the bar, nor scroll tmux without a wheel (the gateway's page turns swipes into one).
COPY --chmod=755 <<'EOF' /usr/local/bin/box-tmux-menu
#!/bin/sh
c="$1"
tab=$(printf '\t')
# the pane the menu's scroll items act on: the tapping client's own, never another client's
pane=$(tmux display-message -p -c "$c" '#{pane_id}')
# tmux draws no menu taller than the client and says nothing: fit the list to its height
h=$(tmux display-message -p -c "$c" '#{client_height}')
case "$h" in ''|*[!0-9]*) h=24 ;; esac
# nor wider: labels are cut to the client's width (the menu's frame takes 4 columns, its keys 4)
w=$(tmux display-message -p -c "$c" '#{client_width}')
case "$w" in ''|*[!0-9]*) w=80 ;; esac
cut=$((w - 8)); [ "$cut" -gt 34 ] && cut=34; [ "$cut" -lt 6 ] && cut=6
# the scroll rows and their separator, and a separator and "More windows…" kept back in case it is cut
room=$((h - 2 - 4 - 2))
# the home session's windows first, then each project's agents under its name
list=$(tmux list-windows -a -F "#{session_name}${tab}#{window_index}${tab}#{window_name}${tab}#{window_id}" |
  awk -F"$tab" '$1=="home"{print} $1!="home"{o=o $0 "\n"} END{printf "%s", o}')
# too many for the screen: the home session and each project's supervisor only
count=$(printf '%s\n' "$list" | awk -F"$tab" -v OFS="$tab" '$4!="" && $3!="dashboard"{s[$1]=1; n++} END{for (k in s) if (k!="home") n++; print n+0}')
only_sup=0
[ "$count" -gt "$room" ] && only_sup=1
set -- display-menu -c "$c" -t "$pane" -T "#[align=centre] Box " -x 0 -y S \
  "Scroll up a page" u "copy-mode -u" \
  "Scroll down a page" d "send-keys -X page-down" \
  "Stop scrolling" q "send-keys -X cancel" \
  ""
used=0
cut_short=0
last=""
while IFS="$tab" read -r s _ n id; do
  [ -n "$id" ] && [ -n "$n" ] && [ "$n" != dashboard ] || continue
  [ "$only_sup" = 1 ] && [ "$s" != home ] && case "$n" in sup-*) ;; *) continue ;; esac
  case "$s" in home) tag="" ;; devteam-*) tag=$(echo "$s" | sed -E 's/^devteam-//; s/-[0-9a-f]{6}$//') ;; *) tag="$s" ;; esac
  need=1
  [ "$s" != "$last" ] && [ -n "$last" ] && need=2
  [ $((used + need)) -gt "$room" ] && { cut_short=1; break; }
  [ "$need" = 2 ] && set -- "$@" "-#[align=centre]$(printf '%s' "$tag" | sed 's/#/##/g')" "" ""
  last="$s"
  used=$((used + need))
  # a window's name is anyone's on the box, and tmux expands #(...) in a menu label: show it
  # literally; a leading - would make it a disabled item, so it gets a space first
  label=$(printf '%s' "$n" | sed 's/^sup-/* /' | cut -c1-"$cut" | sed 's/#/##/g; s/^-/ -/')
  set -- "$@" "$label" "" "switch-client -c '$c' -t '$id'"
done <<LIST
$list
LIST
# anything left out stays a tap away: tmux's own window tree, full screen
[ "$only_sup" = 1 ] || [ "${cut_short:-0}" = 1 ] && set -- "$@" "" "More windows…" m "choose-tree -Zw"
exec tmux "$@"
EOF
# box-recover: one restore at a time. The boot's and the minute loop's runs hold ~/.box/recover.lock
# (start_recover) and say so with BOX_RECOVER_LOCKED; a run by anyone else (the operator, told of a
# restart before the boot's run has finished) waits for the lock first, so two restores never start
# the same supervisor at once. The variable goes no further than this script.
COPY --chmod=755 <<'EOF' /usr/local/bin/box-recover
#!/bin/sh
if [ "$BOX_RECOVER_LOCKED" != 1 ]; then
  lock="$HOME/.box/recover.lock"
  mkdir -p "$HOME/.box"
  flock -n "$lock" true 2>/dev/null || echo "box-recover: another restore is running (the boot's or the minute loop's); waiting for it to finish" >&2
  exec env BOX_RECOVER_LOCKED=1 flock -w 3600 "$lock" /usr/local/bin/box-recover "$@"
fi
unset BOX_RECOVER_LOCKED
exec /usr/local/bin/node /opt/devteam/cli.mjs recover --machine --in "$HOME/code" --session home --was-up "$HOME/.devteam-supervisors.boot" "$@"
EOF
COPY --chmod=755 <<'EOF' /usr/local/bin/box-status
#!/bin/sh
exec /usr/local/bin/node /opt/devteam/cli.mjs machine status --in "$HOME/code" --notes "$HOME/operator/NOTES.md" "$@"
EOF
# after --, the words are the message, whatever they start with
COPY --chmod=755 <<'EOF' /usr/local/bin/box-tell
#!/bin/sh
exec /usr/local/bin/node /opt/devteam/cli.mjs machine tell --in "$HOME/code" -- "$@"
EOF
COPY --chmod=755 <<'EOF' /usr/local/bin/box-alert
#!/bin/sh
exec /usr/local/bin/node /opt/devteam/cli.mjs machine alert -- "$@"
EOF
# box-events [n]: the box's own events from its platform (Render: deploys, failures, evictions and
# their reasons), newest first, one line each. The key is read from ~/.box/render-api-key (the owner's,
# mode 600) or RENDER_API_KEY, by the kit, into the request's header only: never printed, never on a
# command line. Without one it says how the owner adds it. The first thing to run at any restart.
COPY --chmod=755 <<'EOF' /usr/local/bin/box-events
#!/bin/sh
exec /usr/local/bin/node /opt/devteam/cli.mjs machine events "$@"
EOF
COPY --chmod=755 <<'EOF' /usr/local/bin/box-healthwatch
#!/bin/sh
# The box's health sampler, started by the boot (devteam-dev) with BOX_BOOT_AT, the boot ledger's time
# for this boot. Every 10 s it writes ~/.box/last-readings: /tmp in MB, the memory in use, the oom kill
# count. That file is on the volume, so it outlives an eviction, and the next boot's restart notice
# says what this boot last read (devteam.mjs machine boot-notice). /tmp is measured every minute, and
# every tick while it is over 300 MB: the platform evicts the box when /tmp passes its limit (Render:
# 2 GB; 2026-12-18, 137 evictions in 12 hours from one worker's copies). Over 1 GB it alerts the owner
# once in 30 minutes, naming the biggest folder; over 1.5 GB box-tmpguard stops what writes there.
# A minute's line goes to ~/.box/health.log. One sampler at a time. Cheap: a du a minute, a few reads.
box="$HOME/.box"
mkdir -p "$box"
exec 9>"$box/healthwatch.lock"
flock -n 9 || exit 0
num() { case $1 in ''|*[!0-9]*) echo "$2" ;; *) echo "$1" ;; esac; }
every=$(num "$DEVTEAM_SAMPLE_SECONDS" 10)
watch=$(num "$DEVTEAM_TMP_WATCH_MB" 300)
warn=$(num "$DEVTEAM_TMP_WARN_MB" 1024)
guard=$(num "$DEVTEAM_TMP_GUARD_MB" 1536)
limit=$(num "$DEVTEAM_TMP_LIMIT_MB" 2048)
tmpd=${DEVTEAM_TMP_DIR:-/tmp}
cg=${DEVTEAM_CGROUP:-/sys/fs/cgroup}
boot=${BOX_BOOT_AT:-?}
log="$box/health.log"
tm=0; last=0
while :; do
  now=$(date +%s)
  if [ $((now - last)) -ge 60 ] || [ "$tm" -gt "$watch" ]; then
    tm=$(num "$(du -sxm "$tmpd" 2>/dev/null | cut -f1)" 0)
    last=$now
    measured=1
  else
    measured=
  fi
  m=$(num "$(cat "$cg/memory.current" 2>/dev/null)" 0); m=$((m / 1048576))
  o=$(num "$(awk '$1 == "oom_kill" { print $2 }' "$cg/memory.events" 2>/dev/null)" 0)
  at=$(date -u +%FT%TZ)
  printf 'at=%s boot=%s tmp_mb=%s mem_mb=%s oom_kill=%s\n' "$at" "$boot" "$tm" "$m" "$o" > "$box/last-readings.new" && mv -f "$box/last-readings.new" "$box/last-readings"
  if [ -n "$measured" ]; then
    echo "$at tmp_mb=$tm mem_mb=$m oom_kill=$o load=$(cut -d' ' -f1 /proc/loadavg 2>/dev/null)" >> "$log"
    [ "$(wc -l < "$log")" -gt 20000 ] && tail -n 10000 "$log" > "$log.new" && mv -f "$log.new" "$log"
  fi
  if [ "$tm" -gt "$guard" ]; then
    box-tmpguard >/dev/null 2>&1 < /dev/null &
  elif [ "$tm" -gt "$warn" ] && [ $((now - $(num "$(stat -c %Y "$box/tmp-alerted" 2>/dev/null)" 0))) -gt 1800 ]; then
    : > "$box/tmp-alerted"
    top=$(du -sxm "$tmpd"/* "$tmpd"/.[!.]* 2>/dev/null | sort -rn | head -n 1 | awk '{ print $2 " (" $1 " MB)" }')
    box-alert "/tmp is at $tm MB of the platform's $limit MB limit (past it, the box is evicted). Biggest: ${top:-unknown}. Past $guard MB the box stops what writes there." >/dev/null 2>&1
  fi
  sleep "$every"
done
EOF
COPY --chmod=755 <<'EOF' /usr/local/bin/box-tmpguard
#!/bin/sh
# /tmp past DEVTEAM_TMP_GUARD_MB (1.5 GB) of the platform's limit (Render evicts the box at 2 GB):
# box-healthwatch runs this, and it acts only over that mark, whoever runs it (on the real /tmp the
# mark is never under 512 MB). It acts on one entry only: the biggest in /tmp, and only when that
# entry alone is at least half of /tmp. It never works down the list. It stops what writes there (a
# process with its working folder inside, or a file inside open for writing, and that process's
# parent shells), but never a claude session, tmux, a pane's own shell, postgres or the box's own
# programs (its boot, gateway, hub and dashboards): when one of those writes there, it stops
# nothing. It renames the entry inside /tmp (atomic: later writes land elsewhere), copies that to
# ~/tmp/tmpguard-<utc>, and removes it only after a whole copy; a failed copy is removed and the
# entry put back. It needs the entry's size and 5 GB free there. Whatever it can't do safely, it
# says once, and leaves that entry alone for 24 hours, alerting at most hourly while it stays the
# biggest. It logs to ~/.box/tmpguard.log, alerts the owner and tells the writer's repo. The
# owner's standing rule, 2026-12-18. One run at a time; only this user's processes.
box="$HOME/.box"
mkdir -p "$box"
exec 9>"$box/tmpguard.lock"
flock -n 9 || exit 0
num() { case $1 in ''|*[!0-9]*) echo "$2" ;; *) echo "$1" ;; esac; }
guard=$(num "$DEVTEAM_TMP_GUARD_MB" 1536)
limit=$(num "$DEVTEAM_TMP_LIMIT_MB" 2048)
tmpd=$(realpath -m "${DEVTEAM_TMP_DIR:-/tmp}" 2>/dev/null)
[ -n "$tmpd" ] && [ "$tmpd" != / ] || exit 0
# on the real /tmp, never under 512 MB, whatever the environment says
[ "$tmpd" = /tmp ] && [ "$guard" -lt 512 ] && guard=512
total=$(num "$(du -sxm "$tmpd" 2>/dev/null | cut -f1)" 0)
[ "$total" -gt "$guard" ] || exit 0
log="$box/tmpguard.log"
[ -f "$log" ] && [ "$(wc -l < "$log")" -gt 5000 ] && tail -n 2000 "$log" > "$log.new" && mv -f "$log.new" "$log"
back="$box/tmpguard-backoff"
mkdir -p "$back"
now=$(date -u +%FT%TZ)
me=$(id -u)
say() { echo "$now $*" >> "$log"; }
# a command's errors into the log, each line with the time
logged() { "$@" 2>&1 >/dev/null | while IFS= read -r l; do say "$l"; done; }
alert() { box-alert "$1" >/dev/null 2>&1; }
# an entry's backoff marker, by a checksum of its path (any length of name)
mark() { echo "$back/$(printf '%s' "$1" | cksum | cut -d' ' -f1)"; }
age() { echo $(($(date +%s) - $(num "$(stat -c %Y "$1" 2>/dev/null)" 0))); }
# the single biggest entry
# (NUL-ended, so a newline in a name can't split it: it becomes \001, and the name check gives up)
top=$(du -0sxm "$tmpd"/* "$tmpd"/.[!.]* 2>/dev/null | tr '\n\0' '\001\n' | sort -rn | head -n 1)
sz=$(num "$(printf '%s\n' "$top" | cut -f1)" 0)
dir=$(printf '%s\n' "$top" | cut -f2-)
case $dir in "$tmpd"/?*) ;; *) exit 0 ;; esac
m=$(mark "$dir")
# left alone: an alert at most hourly, and nothing else
if [ -e "$m" ] && [ "$(age "$m")" -lt 86400 ]; then
  [ -e "$m.alerted" ] && [ "$(age "$m.alerted")" -lt 3600 ] && exit 0
  : > "$m.alerted"
  alert "/tmp is at $total MB of the platform's $limit MB limit, and its biggest entry, $dir ($sz MB), is one the box left alone. Look now: see ~/.box/tmpguard.log."
  exit 0
fi
# a passing state (too spread out, no room): one alert an hour for the whole box, nothing marked
for_now() {
  w="$back/box-wide"
  [ -e "$w" ] && [ "$(age "$w")" -lt 3600 ] && exit 0
  : > "$w"
  say "/tmp at $total MB: left $dir ($sz MB) for now: $1"
  alert "/tmp is at $total MB of the platform's $limit MB limit, and the box can't act now: $1. Look now: see ~/.box/tmpguard.log."
  exit 0
}
giveup() {
  : > "$m"; : > "$m.alerted"
  say "/tmp at $total MB: left $dir ($sz MB) alone for 24 hours: $1"
  alert "/tmp is at $total MB of the platform's $limit MB limit. The box left $dir ($sz MB) alone: $1. Look now: see ~/.box/tmpguard.log."
  exit 0
}
case ${dir#"$tmpd"/} in
  *[[:cntrl:]]*) giveup "its name has control characters" ;;
  tmux-*|ssh-*|.X11-unix|.ICE-unix|.font-unix|.XIM-unix|.Test-unix|cc-socks-*|systemd-*) giveup "it is a socket folder" ;;
esac
[ $((sz * 2)) -ge "$total" ] || for_now "no single entry holds half of /tmp ($total MB)"
[ "$(stat -c %u "$dir" 2>/dev/null)" = "$me" ] || giveup "it is another user's"
[ -n "$(find "$dir" -type s -print -quit 2>/dev/null)" ] && giveup "it holds a live socket"
# the entry read is the entry there, about the size read (it may still be growing)
[ -e "$dir" ] || exit 0
[ $(($(num "$(du -sxm -- "$dir" 2>/dev/null | cut -f1)" 0) * 10)) -ge $((sz * 9)) ] || exit 0
comm() { cat "/proc/$1/comm" 2>/dev/null; }
ppid() { awk '$1 == "PPid:" { print $2 }' "/proc/$1/status" 2>/dev/null; }
# never stopped: by name, or the box's own programs by their exact path
spared() {
  case $(comm "$1") in claude|tmux*|postgres|postmaster|tini|ttyd) return 0 ;; esac
  a=$(tr '\0' '\n' < "/proc/$1/cmdline" 2>/dev/null | head -n 3 | tr '\n' ' ')
  case " $a" in
    *" /usr/local/bin/devteam-box "*|*" /usr/local/bin/devteam-dev "*|*" /opt/devteam/gateway.mjs "*|*" /usr/local/bin/box-healthwatch "*|*" /usr/local/bin/box-tmpguard "*) return 0 ;;
    *"/devteam.mjs hub "*|*"/devteam.mjs dashboard "*|*"/cli.mjs hub "*|*"/cli.mjs dashboard "*) return 0 ;;
  esac
  return 1
}
# a pane's own shell (its parent is tmux); a claude session's tool shells may be stopped
pane_shell() { case $(comm "$(ppid "$1")") in tmux*) return 0 ;; esac; return 1; }
is_shell() { case $(comm "$1") in sh|bash|dash|zsh|ksh|fish) return 0 ;; esac; return 1; }
# what writes there: a working folder inside it, or a file inside it open for writing. One pass over
# /proc; each link's target compared as a plain prefix, never as a pattern.
tab=$(printf '\t')
holds=$(find /proc/[0-9]*/cwd /proc/[0-9]*/fd -maxdepth 1 -type l -printf '%p\t%l\n' 2>/dev/null | while IFS=$tab read -r link to; do
  case $to in "$dir"|"$dir"/*) ;; *) continue ;; esac
  i=${link#/proc/}; i=${i%%/*}
  case $link in
    */cwd) echo "$i" ;;
    *) fl=$(awk '$1 == "flags:" { print $2 }' "/proc/$i/fdinfo/${link##*/}" 2>/dev/null)
       case $fl in ''|*[!0-7]*) ;; *) [ $((0$fl & 3)) -ne 0 ] && echo "$i" ;; esac ;;
  esac
done | sort -un)
holders=""
for i in $holds; do
  [ "$i" = "$$" ] && continue
  [ "$(stat -c %u "/proc/$i" 2>/dev/null)" = "$me" ] || continue
  holders="$holders $i"
done
for i in $holders; do
  if spared "$i"; then giveup "pid $i ($(comm "$i")) writes there, and the box never stops it"; fi
  if pane_shell "$i"; then giveup "pid $i ($(comm "$i")) writes there, and it is a pane's own shell"; fi
done
# room for the copy, before anything is stopped
free=$(num "$(df -Pm "$HOME/tmp" 2>/dev/null | awk 'NR == 2 { print $4 }')" 0)
[ "$free" -gt $((sz + 5120)) ] || for_now "$HOME/tmp has only $free MB free, too little to move $dir ($sz MB) with 5 GB to spare"
# each writer, and its parent shells up to (never including) what is spared or a pane's shell
stop=""; repo=""
for i in $holders; do
  stop="$stop $i"
  c=$(readlink "/proc/$i/cwd" 2>/dev/null)
  case $c in "$HOME"/code/?*) r=${c#"$HOME"/code/}; repo=${r%%/*} ;; esac
  j=$(ppid "$i")
  while [ -n "$j" ] && [ "$j" -gt 1 ] && [ "$(stat -c %u "/proc/$j" 2>/dev/null)" = "$me" ] && is_shell "$j" && ! spared "$j" && ! pane_shell "$j"; do
    stop="$stop $j"
    c=$(readlink "/proc/$j/cwd" 2>/dev/null)
    [ -n "$repo" ] || case $c in "$HOME"/code/?*) r=${c#"$HOME"/code/}; repo=${r%%/*} ;; esac
    j=$(ppid "$j")
  done
done
stop=$(printf '%s\n' "$stop" | tr ' ' '\n' | grep -x '[0-9][0-9]*' | sort -un | tr '\n' ' ')
stop=${stop% }
if [ -n "$stop" ]; then
  for k in $stop; do say "stop pid=$k comm=$(comm "$k") cwd=$(readlink "/proc/$k/cwd" 2>/dev/null)"; done
  # shellcheck disable=SC2086
  kill -TERM $stop 2>/dev/null
  sleep 2
  # only what is still there, and still the process it was
  for k in $stop; do [ -d "/proc/$k" ] && [ "$(stat -c %u "/proc/$k" 2>/dev/null)" = "$me" ] && ! spared "$k" && kill -KILL "$k" 2>/dev/null; done
fi
said=${stop:+I stopped what wrote $dir (repo ${repo:-unknown}, pids $stop) and }
# renamed inside /tmp first (the same file system: atomic), then copied, then removed
name=${dir#"$tmpd"/}
q="$tmpd/.tmpguard-$(date -u +%Y%m%dT%H%M%SZ)-$$"
mv "$dir" "$q" 2>/dev/null || giveup "${said:+after stopping pids $stop, }it could not be renamed in /tmp"
dest=$(mktemp -d "$HOME/tmp/tmpguard-$(date -u +%Y%m%dT%H%M%SZ)-XXXX") || { logged mv -T "$q" "$dir"; giveup "it could not make a folder in $HOME/tmp"; }
# anything written inside after this mark was still being written: the copy would miss it
stamp="$dest/.copy-started"
: > "$stamp"
if ! cp -a "$q" "$dest/$name" 2>/dev/null; then
  # the partial copy goes, whatever modes cp gave it; the entry goes back
  chmod -R u+rwX "$dest" 2>/dev/null
  logged rm -rf "$dest"
  [ -e "$dest" ] && say "could not remove the partial copy $dest"
  logged mv -T "$q" "$dir"
  [ -e "$q" ] && say "could not put $q back as $dir"
  giveup "${said:+after stopping pids $stop, }the copy to $HOME/tmp failed, so nothing was removed"
fi
if [ -n "$(find "$q" -newer "$stamp" -print -quit 2>/dev/null)" ]; then
  rm -f "$stamp"
  logged mv -T "$q" "$dir"
  [ -e "$q" ] && say "could not put $q back as $dir"
  giveup "${said:+after stopping pids $stop, }something still writes there (files changed during the copy); the copy is kept in $dest"
fi
rm -f "$stamp"
chmod -R u+rwX "$q" 2>/dev/null
logged rm -rf "$q"
if [ -e "$q" ]; then
  dir=$q; m=$(mark "$q")
  giveup "${said:+after stopping pids $stop, }it was copied to $dest/$name, but the rest of $q could not be removed"
fi
moved="moved it to $dest/$name (nothing deleted)"
say "/tmp at $total MB: $dir ($sz MB) $moved; stopped: ${stop:-none}; repo: ${repo:-unknown}"
alert "/tmp reached $total MB of the platform's $limit MB limit. ${said:-Nothing was writing $dir; the box }$moved. See ~/.box/tmpguard.log."
[ -n "$repo" ] && box-tell "$repo" "From the box: /tmp reached $total MB, and the platform evicts the box at $limit MB. It stopped what wrote $dir (pids $stop) and $moved. Put large scratch in \$TMPDIR ($HOME/tmp), never /tmp, and do not rerun it into /tmp on resume." >/dev/null 2>&1
exit 0
EOF
# the owner's threads with the operator, from the hub's Overview: box-thread list --waiting, box-thread
# show <id>, box-thread reply <id> "<words>" (kept in ~/operator/threads.jsonl). show says which
# owner turns the gateway signed; the image's node and kit, with nothing from dev's environment
# that would load other code into it, and only root's folders on its PATH (mise's shims, first on
# dev's, are anyone's: a program planted there would run inside it).
COPY --chmod=755 <<'EOF' /usr/local/bin/box-thread
#!/bin/sh
exec /usr/bin/env -u NODE_OPTIONS -u NODE_PATH -u NODE_REPL_EXTERNAL_MODULE PATH=/usr/local/bin:/usr/bin:/bin /usr/local/bin/node /opt/devteam/cli.mjs operator-thread "$@"
EOF
COPY --chmod=755 <<'EOF' /usr/local/bin/box-pg
#!/bin/sh
set -eu
v=${1:-17}
bin=/usr/lib/postgresql/$v/bin
[ -x "$bin/pg_ctl" ] || { echo "box-pg: no Postgres $v in this image (it has: $(ls /usr/lib/postgresql | tr '\n' ' '))" >&2; exit 2; }
d="$HOME/.pg/$v"
if [ "$v" = 17 ]; then port=5432; else port=$((5400 + v)); fi
if [ ! -f "$d/PG_VERSION" ]; then
  mkdir -p "$HOME/.pg"
  "$bin/initdb" -D "$d" -U dev -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
  printf "port = %s\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = '/var/run/postgresql'\nsynchronous_commit = off\n" "$port" >> "$d/postgresql.conf"
  new=1
fi
"$bin/pg_ctl" -D "$d" status >/dev/null 2>&1 || "$bin/pg_ctl" -D "$d" -l "$d/server.log" -w start >/dev/null
if [ "${new:-}" = 1 ]; then
  "$bin/createdb" -h /var/run/postgresql -p "$port" dev
  "$bin/createuser" -h /var/run/postgresql -p "$port" -s postgres
fi
echo "box-pg: Postgres $v on port $port"
EOF

# The checklists and habits that say asdf work here: mise reads the same .tool-versions.
COPY --chmod=755 <<'EOF' /usr/local/bin/asdf
#!/bin/sh
exec mise "$@"
EOF

COPY --chmod=755 <<'EOF' /usr/local/bin/devteam-reclaim
#!/bin/sh
exec setpriv --reuid=gw --regid=gw --init-groups env HOME=/data/gateway DEVTEAM_GATEWAY_DIR=/data/gateway /usr/local/bin/node /opt/devteam/gateway.mjs reclaim
EOF

# macOptionClickForcesSelection: tmux owns the mouse, so scrolling works, and on a Mac the terminal
# lets a selection past it only with Option held (Shift, elsewhere), and only with this set.
# dev's side: the shell's first-run notes, the tmux session the terminal opens, every repo's
# dashboard again after a restart (in that repo's own tmux session), the operator in window 0 (which brings back the supervisors),
# and ttyd on loopback. What it says goes to ~/box.log, on the volume: its output is kept off the
# platform's log (devteam-box says why).
COPY --chmod=755 <<'EOF' /usr/local/bin/devteam-dev
#!/bin/sh
cd "$HOME"
mkdir -p code
note() { echo "$(date -u +%FT%TZ) $*" >> "$HOME/box.log"; }
# Temporary files go on the volume, not the instance's own disk: builds, gate copies and test
# runs write hundreds of MB there at a time, and a platform that caps a container's ephemeral
# storage evicts it (a new pod, the work in flight lost) when they pile up. tmux, every agent and
# every build below inherit it. What a restart left there more than a day ago goes.
mkdir -p "$HOME/tmp" && chmod 700 "$HOME/tmp"
export TMPDIR="$HOME/tmp"
# What box-tmpguard moved out of /tmp (tmpguard-<utc>) stays until someone looks at it and removes it.
find "$HOME/tmp" -mindepth 1 -maxdepth 1 ! -name 'tmpguard-*' -mtime +1 -exec rm -rf {} + 2>/dev/null
# Nothing runs git yet, so a lock in a repo is one a process killed by the restart left. Pane ids
# start again at %0, so one noted before this boot could be another program's by now; its mark
# (supervisor-pane-role) goes with it.
# Only inside each repo's own .git (a worktree's locks live in its repo's .git/worktrees/), never a
# walk of every worktree and node_modules: that took minutes on a box with many checkouts.
for g in "$HOME"/code/*/.git "$HOME"/code/*/*/.git; do [ -d "$g" ] && find "$g" -name '*.lock' -type f -delete 2>/dev/null; done
# so is a Postgres pid file: its old pid is often held by another process by now, and it wouldn't start
rm -f "$HOME"/.pg/*/postmaster.pid
rm -f "$HOME"/code/*/docs/devteam/run/supervisor-pane "$HOME"/code/*/docs/devteam/run/supervisor-pane-role
# tmux starts login shells, which read .profile, and Debian's reads .bashrc
[ -f .profile ] || cp /etc/skel/.profile .profile
[ -f .tmux.conf ] || printf 'set -g mouse on\nset -g history-limit 50000\nset -g default-terminal tmux-256color\nset -g default-shell /bin/bash\n' > .tmux.conf
# copying in tmux, or in a program in it, reaches the browser's clipboard (the gateway's terminal page takes OSC 52)
grep -q set-clipboard .tmux.conf || printf "set -g set-clipboard on\nset -as terminal-features ',xterm-256color:clipboard'\n" >> .tmux.conf
# Claude Code asks for it in every pane: without it, it can't tell when its pane gains or loses focus
grep -q focus-events .tmux.conf || echo 'set -g focus-events on' >> .tmux.conf
# a phone's screen (under 80 columns): short tabs and no status-right; every screen gets the ☰ menu
# (box-tmux-menu) to scroll and reach any window
grep -q MouseDown1StatusLeft .tmux.conf || cat >> .tmux.conf <<'TMUX'
set -g status-left '#[reverse] ☰ #[default] '
set -g status-left-length 5
set -g window-status-separator ''
set -g status-right '#{?#{e|<:#{client_width},80},,"#{=21:pane_title}" %H:%M %d-%b-%y}'
set -g window-status-format '#{?#{e|<:#{client_width},80}, #I #{=7:#{s/^sup-//:window_name}} , #I:#W#F }'
set -g window-status-current-format '#[reverse]#{?#{e|<:#{client_width},80}, #I #{=7:#{s/^sup-//:window_name}} , #I:#W#F }#[default]'
bind -n MouseDown1StatusLeft run-shell -b "box-tmux-menu '#{client_name}'"
TMUX
# ⌘⌥←/→ in the terminal page (gateway.mjs, TERM_KEYS) arrive as Ctrl+Alt+Shift+←/→: previous and next window
grep -q 'C-M-S-Left' .tmux.conf || echo 'bind -n C-M-S-Left previous-window' >> .tmux.conf
grep -q 'C-M-S-Right' .tmux.conf || echo 'bind -n C-M-S-Right next-window' >> .tmux.conf
if [ ! -f .bashrc ]; then
  cp /etc/skel/.bashrc .bashrc
  cat >> .bashrc <<'RC'
eval "$(mise activate bash)"
[ -f ~/.devteam-quiet ] || cat <<'MOTD'
devteam box. Window 0 (operator) looks after the box: tell it what you want. Closed, it comes back within a minute; don't rename it. First time here:
  in window 0, log in to Claude Code
  claude plugin marketplace add obra/superpowers-marketplace && claude plugin install superpowers@superpowers-marketplace
  for Codex:     codex plugin marketplace add obra/superpowers && codex plugin add superpowers@superpowers-dev
  for OpenCode:  add "plugins": ["superpowers@git+https://github.com/obra/superpowers.git"] to ~/.config/opencode/opencode.json; it is fetched at the next start
  gh auth login && gh auth setup-git       # GitHub, and git over HTTPS with it
  git config --global user.name '…' && git config --global user.email '…'
Add a repo:  cd ~/code && gh repo clone <owner/repo> && cd <repo> && claude "Use github.com/sanctuarycomputer/devteam to set up a fleet in this repo"; once it is done, /exit it and start the supervisor with its guards: box-recover --force --fresh --only <repo>
Tools: languages per project with mise (mise install; asdf works too). box-pg 16 starts another Postgres. ~/.box/boot.sh is what starts at boot.
Figma: in Claude, /mcp, pick figma and log in once; new sessions then have it, with your Figma access. Use an account limited to the files the fleet needs.
Context7: every session can look up current library docs (a lookup sends Context7 what the session writes). For more than its free rate: a key from context7.com alone on the first line of ~/.box/context7-key (chmod 600), then claude mcp remove -s user context7; rm ~/.box/context7-mcp; the next boot adds it. The key then sits in Claude Code's user config, readable by every agent here.
Expo: npx expo start --tunnel for your phone; eas build for builds.
Heroku: heroku login -i, with a token from heroku authorizations:create --expires-in <seconds> --scope <scopes> on your laptop as the password. It lands in ~/.netrc, readable by every agent here, so keep it narrow and short. (The browser login is refused from another IP.)
tmux: C-b s lists every session (each repo's supervisor and its workers); C-b d leaves one. touch ~/.devteam-quiet hides this.
MOTD
RC
fi
# What was up before this boot, for the operator's box-recover. Only a list with something in it:
# a boot that never got as far as bringing them back must not lose them to the next.
up="$HOME/.devteam-supervisors"
# An older image's ages, kept beside the list: they are the list's own lines now, for the roots
# still on it. That file was rewritten at every boot and never pruned, so it also names
# supervisors stopped since: those stay stopped.
if [ -f "$up.boot.at" ]; then [ -f "$up.boot" ] && awk 'NR == FNR { r = $0; sub(/^[0-9]+ /, "", r); b[r]; next } { r = $0; sub(/^[0-9]+ /, "", r) } (r in b)' "$up.boot" "$up.boot.at" > "$up.boot.was"; [ -s "$up.boot.was" ] && cat "$up.boot.was" >> "$up.boot"; rm -f "$up.boot.at" "$up.boot.was"; fi
# Added to what is there, each with when it was listed: a supervisor the last restore could not
# start stays listed, and one up just before this boot is new again. An entry no restore has used
# for 3 days is out of date (whoever it held has been stopped or restarted since): the kit's
# recover --machine leaves it out, and drops it from the list.
if [ -s "$up" ]; then now=$(date +%s); sed "s/^/$now /" "$up" >> "$up.boot"; fi
rm -f "$up"
# figma-mcp start
# Figma's MCP for new sessions on the box, with no token in it: the owner logs in once (/mcp, figma)
# and Claude Code keeps that login on the disk and renews it. Before any session starts, since a
# session rewrites the same config file. Once per disk, so a server the owner removed stays removed;
# delete ~/.box/figma-mcp to add it again. Nothing here may stop the boot.
mkdir -p .box 2>/dev/null || :
if [ ! -e .box/figma-mcp ]; then
  if timeout 30 claude mcp get figma 2>/dev/null | grep -q 'Scope: User config' \
    || timeout 30 claude mcp add --transport http --scope user figma https://mcp.figma.com/mcp >> box.log 2>&1; then
    touch .box/figma-mcp 2>/dev/null || note "could not mark the Figma MCP as added"
  else
    note "could not add the Figma MCP (see box.log); the next boot tries again"
  fi
fi
# figma-mcp end
# context7-mcp start
# Context7's MCP for new sessions on the box: current docs for the libraries a session uses, so it
# looks an API up instead of writing it from memory. Its hosted server, so nothing to install or pin.
# What a lookup sends is whatever query text the session writes (meant as a library name and a
# topic; nothing here limits it), Context7 can change its tools at any time, and its replies go
# into the session as a third party's text. Without a key it is limited per address, which every
# session here shares: with a key on the first line of ~/.box/context7-key (the owner makes it at
# context7.com/dashboard) it goes as a header, and so lands in Claude Code's user config, readable
# by every agent on the box. A key file with no key on its first line is noted and nothing is
# added, so it is not quietly added keyless. Once per disk, as Figma's: delete ~/.box/context7-mcp
# to add it again. Nothing here may stop the boot.
if [ ! -e .box/context7-mcp ]; then
  c7key=$(head -n 1 .box/context7-key 2>/dev/null | tr -d '[:space:]')
  if [ -e .box/context7-key ] && [ -z "$c7key" ]; then
    note "~/.box/context7-key has no key on its first line: Context7's MCP not added; the next boot tries again"
  elif timeout 30 claude mcp get context7 2>/dev/null | grep -q 'Scope: User config'; then
    touch .box/context7-mcp 2>/dev/null || note "could not mark the Context7 MCP as added"
  # the keyed add's output is dropped, not logged: what a CLI version echoes of its header is its own
  elif if [ -n "$c7key" ]; then
      timeout 30 claude mcp add --transport http --scope user context7 https://mcp.context7.com/mcp --header "CONTEXT7_API_KEY: $c7key" >/dev/null 2>&1
    else
      timeout 30 claude mcp add --transport http --scope user context7 https://mcp.context7.com/mcp >> box.log 2>&1
    fi; then
    touch .box/context7-mcp 2>/dev/null || note "could not mark the Context7 MCP as added"
  else
    note "could not add the Context7 MCP; the next boot tries again"
  fi
  unset c7key
fi
# context7-mcp end
# account-dialog start
# Claude Code (2.1.337 on) stops every open session begun under one account at "This session belongs
# to another account" once cswap switches the active one, and ends that session's background subagents
# mid-work ("so nothing was sent"). Here a switch is routine (cswap rotates the box's accounts), so the
# check is off: the image's ENV sets CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1 for everything the boot
# starts, and here it goes into Claude Code's user settings too (env), which every session on the box
# reads, whatever its shell kept (claude-swap's `cswap config set claude.disableAccountDialog true`
# writes the same). Every boot, before any session starts: merged into what is there (every other key
# and env entry kept, the file's mode too), and written only when it isn't "1" yet. A file that isn't
# a JSON object, or whose env isn't one, is noted and left alone. Nothing here may stop the boot. The
# kit still restarts, fresh, a session that meets the dialog anyway (one started before this; kit-1486).
if ! ad_out=$(/usr/local/bin/node -e '
const fs = require("fs"), path = require("path");
let f = process.argv[1];
try { f = fs.realpathSync(f); } catch {}
let text = "";
try { text = fs.readFileSync(f, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
const s = text.trim() ? JSON.parse(text) : {};
if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("it is not a JSON object");
if (s.env !== undefined && (!s.env || typeof s.env !== "object" || Array.isArray(s.env))) throw new Error("its env is not an object");
if (s.env && s.env.CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG === "1") process.exit(0);
s.env = { ...(s.env || {}), CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: "1" };
let mode = 0o600;
try { mode = fs.statSync(f).mode & 0o777; } catch {}
fs.mkdirSync(path.dirname(f), { recursive: true });
const tmp = f + ".devteam-" + process.pid;
fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + "\n", { mode });
fs.chmodSync(tmp, mode);
fs.renameSync(tmp, f);
' "$HOME/.claude/settings.json" 2>&1); then
  note "could not turn off Claude Code's account dialog in ~/.claude/settings.json (left as it was): $(printf '%s' "$ad_out" | grep -m1 -E 'Error|error' || printf '%s' "$ad_out" | tail -n 1)"
fi
unset ad_out
# account-dialog end
# Window 0 is the operator (operator.md): the first thing the Terminal shows, and what checks the restore.
# A window named operator in home is how the box knows it is up: one closed, even on purpose, is back
# within a minute (the minute loop), and one renamed is no longer seen, so a second starts.
# start_operator: at boot, and again whenever the minute loop finds the tmux server lost ($1 says
# which). Only if home has no operator window: a home the terminal made meanwhile gets one added.
# .box/stopping is the box's stop under way (devteam-box marks it): a mark left from the last boot goes.
mkdir -p operator .box
rm -f .box/stopping
# boot-ledger start
# The boot ledger: a line a boot in ~/.box/boot-ledger (when, the platform's instance and service, the
# deploy: its commit, else the image's kit release), and what the last boot's sampler read last, kept
# as last-readings.prev before this boot's sampler starts. From them the kit words the operator's
# restart notice (machine boot-notice): boots in the last hour, how long the last one lived, its last
# /tmp, memory and oom kills, whether the deploy changed, and BOOT LOOP at 3 in an hour on one deploy.
# On 2026-12-18 a box was evicted 137 times in 12 hours (/tmp past Render's 2 GB), and its operator,
# told only "The box restarted." each time, never saw the loop. devteam-dev run again by hand counts
# as a boot here too. Nothing here may stop the boot.
boot_at=$(date -u +%FT%TZ)
printf 'at=%s instance=%s service=%s deploy=%s\n' "$boot_at" "${RENDER_INSTANCE_ID:--}" "${RENDER_SERVICE_ID:--}" "${RENDER_GIT_COMMIT:-${DEVTEAM_KIT_RELEASE:--}}" >> .box/boot-ledger
[ "$(wc -l < .box/boot-ledger)" -gt 1000 ] && tail -n 500 .box/boot-ledger > .box/boot-ledger.new && mv -f .box/boot-ledger.new .box/boot-ledger
[ -f .box/last-readings ] && mv -f .box/last-readings .box/last-readings.prev
# typed inside single quotes (start_operator): no quote or backslash gets through
boot_notice=$(timeout 30 /usr/local/bin/node /opt/devteam/cli.mjs machine boot-notice 2>/dev/null | head -n 1 | tr -d "'\\\\")
[ -n "$boot_notice" ] || boot_notice='The box restarted.'
note "boot: $boot_notice"
# the sampler: /tmp, memory and oom kills into ~/.box/last-readings every 10 s, and the /tmp guard
BOX_BOOT_AT=$boot_at box-healthwatch >/dev/null 2>&1 < /dev/null &
# boot-ledger end
start_operator() {
  timeout 20 tmux list-windows -t =home -F '#{window_name}' 2>/dev/null | grep -qx operator && return 0
  if timeout 20 tmux has-session -t =home 2>/dev/null; then
    timeout 20 tmux new-window -d -t '=home:0' -n operator -c "$HOME/operator" 2>/dev/null || timeout 20 tmux new-window -d -t '=home:' -n operator -c "$HOME/operator" || return 1
  else
    timeout 20 tmux new-session -d -s home -n operator -c "$HOME/operator" || return 1
    timeout 20 tmux new-window -d -t '=home:' -n shell -c "$HOME"
  fi
  ask='You are the sanctuarycomputer/devteam operator for this box. The boot is running box-recover, and what it prints lands in ~/.box/recover.log when it finishes (box-recover run by hand waits for it): read it, sort out anything NOT started, and make sure your supervisors are all up and running.'
  case $1 in lost) why='The tmux server on this box stopped, and every window on it went with it; it was started again as at a boot.' ;; *) why=${boot_notice:-The box restarted.} ;; esac
  if ls "$HOME"/.claude/projects/-data-home-operator/*.jsonl >/dev/null 2>&1; then c='--continue'; ask="$why $ask"; else c=''; case $why in 'BOOT LOOP:'*) ask="$why $ask" ;; esac; fi
  # its job is in its system prompt, so what it's told, and what the owner tells it, stays plain English
  # (and holds no ' : it is typed inside one)
  timeout 20 tmux send-keys -t '=home:operator' -l "export DEVTEAM_ROLE=operator; claude $c --dangerously-skip-permissions --append-system-prompt \"\$(cat /opt/devteam/operator.md)\" '$ask'"
  timeout 20 tmux send-keys -t '=home:operator' Enter
}
start_operator boot
# The machine's hub, from /opt/devteam/cli.mjs (devteam.mjs hub), in window home:hub: started here, so it
# is up by the time the dashboards start (each steps back from the port: DEVTEAM_IMAGE_HUB), and
# brought back by the minute loop below. Its cwd is $HOME and its kit has no repo, so nothing it
# starts takes a writer from a checkout's branch. The command is made here, not by the pane's shell:
# a pane gets the tmux server's environment, which anything on the box can change, so the release is
# expanded from the image's own (and only when it is plainly vN.N.N; hub serves with none and says
# so otherwise), and env drops what would load other code into node or point the hub at another
# home or port, and sets HOME to dev's own. -t '=home:' with the colon: a bare =home is first a window named home in the
# current session. Started only if home has no hub window yet (devteam-dev run again by hand), as
# the minute loop does; with no tmux server at all it starts none (the minute loop's restore
# starts everything). hub_wait gives it ${DEVTEAM_HUB_WAIT_SECONDS:-15}s to answer, then goes on.
hub_window() { case $DEVTEAM_KIT_RELEASE in *[!v0-9.]*) hub_rel= ;; *) hub_rel=$(printf '%s\n' "$DEVTEAM_KIT_RELEASE" | grep -xE 'v[0-9]+\.[0-9]+\.[0-9]+') ;; esac; hub_cmd="while :; do /usr/bin/env -u NODE_OPTIONS -u NODE_PATH -u NODE_REPL_EXTERNAL_MODULE -u DEVTEAM_HOME -u DEVTEAM_RUN -u DEVTEAM_PROJECT -u DEVTEAM_HUB_PORT HOME='$HOME' PATH=/usr/local/bin:/usr/bin:/bin /usr/local/bin/node /opt/devteam/cli.mjs hub --release '$hub_rel'; sleep 1; done"; if timeout 20 tmux has-session -t =home 2>/dev/null; then timeout 20 tmux new-window -d -t '=home:' -n hub -c "$HOME" "$hub_cmd"; elif timeout 20 tmux list-sessions >/dev/null 2>&1; then timeout 20 tmux new-session -d -s home -n hub -c "$HOME" "$hub_cmd"; fi; }
hub_wait() { hub_w=${DEVTEAM_HUB_WAIT_SECONDS:-15}; case $hub_w in ''|*[!0-9]*|0?*) hub_w=15 ;; esac; hub_end=$(( $(date +%s) + hub_w )); while :; do curl -fsS --max-time 1 "http://127.0.0.1:$DEVTEAM_IMAGE_HUB/instances.json" 2>/dev/null | grep -q '"hub":1[,}]' && return 0; [ "$(date +%s)" -lt "$hub_end" ] || { note "hub: nothing answered hub 1 on 127.0.0.1:$DEVTEAM_IMAGE_HUB after ${hub_w}s; going on (see ~/.devteam/hub-$DEVTEAM_IMAGE_HUB.log)"; return 1; }; sleep 1; done; }
timeout 20 tmux list-windows -t =home -F '#{window_name}' 2>/dev/null | grep -qx hub || hub_window
# The operator's tick: typed into its window every 30 minutes. Never over someone's half-typed line, a
# dialog (Enter would answer it), a usage limit, or into whatever else has the pane (a shell, vim, psql:
# the kit's machine pane-state says which). Held back, it tries again each minute for 10 minutes, then
# waits for the next one, and after three in a row it raises an alert (one, however long it lasts), so a held
# operator can't go quiet.
# Claude Code queues what's typed during a turn, so a busy operator just gets it after.
# Every tmux call here has a time limit: a send-keys that never returned once wedged this loop for
# hours, with no check-in and no alert. One that times out counts as held back.
tick='Check on the box and your supervisors.'
( held=0; raised=
  while :; do
    sleep "${DEVTEAM_OPERATOR_TICK_SECONDS:-1800}"
    n=0; s=
    while [ "$n" -lt "${DEVTEAM_OPERATOR_TICK_RETRIES:-10}" ]; do
      p=$(timeout 20 tmux display-message -p -t home:operator '#{pane_id}' 2>/dev/null) && s=$(timeout 60 /usr/local/bin/node /opt/devteam/cli.mjs machine pane-state "$p" 2>/dev/null) || s=gone
      case $s in ready|busy) if timeout 20 tmux send-keys -t "$p" -l "$tick" && timeout 20 tmux send-keys -t "$p" Enter; then s=; break; fi; s=stuck ;; esac
      n=$((n + 1))
      sleep "${DEVTEAM_OPERATOR_TICK_RETRY_SECONDS:-60}"
    done
    if [ -z "$s" ]; then
      # only what this loop raised: the operator's own alert is the operator's to clear
      if [ -n "$raised" ] && [ "$(cat "$HOME/.box/alert" 2>/dev/null)" = "$raised" ]; then box-alert --clear >/dev/null; fi
      held=0; raised=
    else
      held=$((held + 1))
      note "the operator's check-in was held back: its pane is at $s ($held in a row)"
      if [ "$held" -ge "${DEVTEAM_OPERATOR_TICK_ALERT_AFTER:-3}" ]; then
        raised="The operator's check-ins are being held back: its pane is at $s. Look at window 0 of the terminal."
        box-alert "$raised" >/dev/null
      fi
    fi
  done ) &
# The operator back from a usage limit. Each project's dashboard relaunches its own sessions stopped at a
# limit once an account has room (accounts-tick); nothing looks after window 0, which sat at the limit
# menu for hours once. Each minute the kit says whether the operator is stopped at a limit and whether
# the active account has room (machine limit-state): with room, its process is replaced and it starts
# again on the same conversation, never a key sent to the menu (so nothing can pick usage credits), at
# most once in 10 minutes; with every account at its limit, one alert says so, cleared once there is
# room (room) or the operator is no longer stopped (none). A person, a draft or another prompt in the pane
# leaves it alone (unsafe); unsafe and unknown (cswap unread, or a usage read that failed) change nothing,
# and hold the alert: clearing on them would raise it again a minute later and push it to the owner again.
( last=0; raised=
  while :; do
    sleep "${DEVTEAM_OPERATOR_LIMIT_SECONDS:-60}"
    p=$(timeout 20 tmux display-message -p -t home:operator '#{pane_id}' 2>/dev/null) || continue
    ls=$(timeout 90 /usr/local/bin/node /opt/devteam/cli.mjs machine limit-state "$p" 2>/dev/null) || continue
    case $ls in room|none) if [ -n "$raised" ] && [ "$(cat "$HOME/.box/alert" 2>/dev/null)" = "$raised" ]; then box-alert --clear >/dev/null; fi; raised= ;; esac
    case $ls in
      room)
        now=$(date +%s)
        if [ $((now - last)) -ge "${DEVTEAM_OPERATOR_LIMIT_COOLDOWN:-600}" ]; then
          last=$now
          note "the operator was stopped at a usage limit and the active account has room: restarting it on the same conversation"
          if timeout 20 tmux respawn-pane -k -t "$p" -c "$HOME/operator"; then
            sleep 3
            again='You were restarted after a usage limit, on this same conversation, by the box. Carry on from where you were, then check on the box and your supervisors.'
            timeout 20 tmux send-keys -t "$p" -l "export DEVTEAM_ROLE=operator; claude --continue --dangerously-skip-permissions --append-system-prompt \"\$(cat /opt/devteam/operator.md)\" '$again'" && timeout 20 tmux send-keys -t "$p" Enter
          fi
        fi ;;
      no-room)
        if [ -z "$raised" ]; then
          raised="Every Claude account is at its usage limit, the operator's included. Fleets and the operator restart on their own once one resets or you add an account (cswap add)."
          box-alert "$raised" >/dev/null
        fi ;;
    esac
  done ) &
# The box's global tools, on the disk: edit the file to change them, and they come back each boot.
mkdir -p .box .config/mise
[ -f .config/mise/config.toml ] || cat > .config/mise/config.toml <<'TOML'
# .ruby-version, .python-version and .nvmrc pin a repo's versions as they do with asdf or rbenv; mise
# ignores them unless told, and then a repo gets no Ruby at all and box-status still says tools=ok
[settings]
idiomatic_version_file_enable_tools = ["ruby", "python", "node"]

[tools]
node = "22"
python = "3.12"
uv = "latest"
pnpm = "latest"
gitleaks = "latest"
shellcheck = "latest"
sops = "latest"
age = "latest"
"npm:eas-cli" = "latest"
# the CLIs production sensors read through (CLI_LOGIN in devteam.mjs), besides heroku below
sentry-cli = "latest"
vercel = { version = "latest", allow_builds = ["esbuild"], trust_policy_excludes = ["undici"] }

# Heroku's standalone CLI brings its own Node (the npm one runs on a repo's pinned Node, and refuses
# one older than 20). Only heroku is exposed: bin/ also holds that node, which must not stand in for a repo's.
[tools."http:heroku"]
version = "11.12.1"
bin_path = "exposed"
strip_components = 1
postinstall = "mkdir -p \"$MISE_TOOL_INSTALL_PATH/exposed\" && ln -sf ../bin/heroku \"$MISE_TOOL_INSTALL_PATH/exposed/heroku\""

[tools."http:heroku".platforms]
linux-x64 = { url = "https://cli-assets.heroku.com/versions/11.12.1/41f59c1/heroku-v11.12.1-41f59c1-linux-x64.tar.gz", checksum = "sha256:84bde36a3fa91df7832e2af5308591571d9d2a2efd80d6c7031aaf36bd2b4af7" }
linux-arm64 = { url = "https://cli-assets.heroku.com/versions/11.12.1/41f59c1/heroku-v11.12.1-41f59c1-linux-arm64.tar.gz", checksum = "sha256:ea38ad6e5bbe90380cf9b8e3ad8f6cf6bc23b913008814432902e9d26ce8786e" }
TOML
( mise install ) >> .box/mise.log 2>&1 &
# What this box starts at boot, before any supervisor comes back: its `brew services`, on the disk.
[ -f .box/boot.sh ] || cat > .box/boot.sh <<'BOOT'
#!/bin/sh
# Runs at every boot, as dev, before the supervisors resume. Add what your projects need running.
box-pg 17                  # the default Postgres, port 5432
# box-pg 16                # port 5416
# box-pg 14                # port 5414
# redis-server --daemonize yes --bind 127.0.0.1 --dir "$HOME/.box"
BOOT
timeout 120 sh .box/boot.sh >> box.log 2>&1 || note "boot.sh failed (exit $?): see box.log"
hub_wait || :
# start_dashboards: every adopted repo's dashboard, at boot and again after a lost tmux server. One
# already in its window stays as it is.
start_dashboards() {
  for k in "$HOME"/code/*/docs/devteam/scripts/devteam.mjs; do
    [ -f "$k" ] || continue
    r=${k%/docs/devteam/scripts/devteam.mjs}
    # adopted repos only, as the kit counts them: a checkout of devteam itself has the kit but
    # no settings, and its dashboard would only fail every 5s in a window of its own
    [ -f "$r/docs/devteam/project/settings.md" ] || continue
    # In the project's own tmux session, as the window named dashboard: where the kit keeps it
    # (supervisor.md, the dashboard), so a supervisor that resumes finds it there and starts no
    # second one on another port. A kit too old to name its session keeps it in home.
    c="while :; do /usr/local/bin/node docs/devteam/scripts/devteam.mjs dashboard; sleep 5; done"
    s=$(cd "$r" && /usr/local/bin/node docs/devteam/scripts/devteam.mjs settings --get tmux_session 2>/dev/null) || s=
    if [ -z "$s" ] || [ "$s" = null ]; then
      w="dash-$(basename "$r")"
      timeout 20 tmux list-windows -t =home -F '#{window_name}' 2>/dev/null | grep -qxF "$w" || timeout 20 tmux new-window -d -t '=home:' -n "$w" -c "$r" "$c"
    elif timeout 20 tmux has-session -t "=$s" 2>/dev/null; then
      timeout 20 tmux list-windows -t "=$s" -F '#{window_name}' 2>/dev/null | grep -qx dashboard || timeout 20 tmux new-window -d -t "=$s:" -n dashboard -c "$r" "$c"
    else
      timeout 20 tmux new-session -d -s "$s" -n dashboard -c "$r" "$c"
    fi
  done
}
# start_recover [wait]: box-recover, in the background, into ~/.box/recover.log, one at a time, so a
# restore never races the boot's. With wait (the boot) it waits its turn; without (the minute loop)
# it starts nothing when a run is under way. Either way a run that didn't happen leaves
# ~/.box/recover.owed, and the loop tries again the next minute, so no queue of waiting runs builds
# up while the box has no tmux server, and none is lost.
owed="$HOME/.box/recover.owed"
start_recover() {
  if [ "$1" = wait ]; then f='-w 3600'; else flock -n "$HOME/.box/recover.lock" true 2>/dev/null || { : > "$owed"; return 1; }; f=-n; fi
  ( flock $f 9 || { : > "$owed"; note "box-recover: another run held it; this one did not run, the next minute tries again"; exit 1; }; BOX_RECOVER_LOCKED=1 /usr/local/bin/box-recover > "$HOME/.box/recover.log" 2>&1 ) 9> "$HOME/.box/recover.lock" &
}
start_dashboards
# The restore runs here, after boot.sh and the dashboards, not by the operator's hand: an operator
# resumed on its old conversation can reach for a command from before the deploy, and every supervisor
# waits on it. Safe to run again, so the operator running it too changes nothing. In the background:
# the terminal comes up meanwhile. It reads the list saved above; the loop below keeps it current.
rm -f "$owed"
start_recover wait
# Which supervisors are up, kept on the volume each minute: a machine that dies writes nothing at
# the end, and one the owner stopped (its pane gone, or back at a shell) is off the list by then.
# tmux not answering (a call timing out) leaves everything as it was. First, a lost tmux server: on
# 2026-11-16 a test's kill-server, run in a pane, stopped the box's, and with it every supervisor,
# worker, dashboard and the operator. The server's pid changed (the terminal or anything else
# started a new one), or no server: the box is brought back as at a boot, from the list as it stood
# the minute before, never from the new server, which has nobody on it yet. That list holds only
# what was running: what the owner stopped (back at a shell, or closed) was off it already. Every
# step is safe to run again, so a loss that repeats only restores again. Pane ids start again at %0
# on a new server, so the noted panes go, as at boot. Not while the box stops (devteam-box marks it
# before it closes the server). With the same server, a missing operator window comes back alone.
# Then the hub's window, if it is gone (closed, or the whole home session with it); hub_window
# starts no tmux server. A list-windows that fails for a moment can add a second hub window; it
# only retries the port.
# note_srv: the server's pid; empty when tmux didn't answer in time (the next answer is taken as
# the box's), lost when no server answered (the next one seen is a new server: restore).
note_srv() { srv=$(timeout 20 tmux display-message -p '#{pid}' 2>/dev/null); case $? in 0) ;; 124) srv= ;; *) srv=lost ;; esac; }
note_srv
while :; do
  sleep 60
  [ -e "$HOME/.box/stopping" ] && continue
  now_srv=$(timeout 20 tmux display-message -p '#{pid}' 2>/dev/null); rc=$?
  [ "$rc" = 124 ] && continue
  wins=$(timeout 20 tmux list-windows -t =home -F '#{window_name}' 2>/dev/null); [ "$?" = 124 ] && continue
  [ -z "$srv" ] && [ "$rc" = 0 ] && srv=$now_srv
  if [ "$rc" != 0 ] || [ "$now_srv" != "$srv" ]; then
    [ -e "$HOME/.box/stopping" ] && continue
    note "tmux server lost (pid $srv, now ${now_srv:-none}): bringing the box back as at a boot: the operator, the hub, every dashboard, then box-recover (~/.box/recover.log)"
    # once per server lost: a restore that found no server to start tries again, and adds nothing twice.
    # A supervisor its own kit marked stopped on the old server (the owner closed it since the list
    # was last kept) stays stopped.
    if [ "$srv" != lost ]; then
      if [ -s "$up" ]; then now=$(date +%s); while IFS= read -r r; do grep -Eq '"up": *false' "$r/docs/devteam/run/supervisor-up.json" 2>/dev/null || echo "$now $r"; done < "$up" >> "$up.boot"; fi
      rm -f "$HOME"/code/*/docs/devteam/run/supervisor-pane "$HOME"/code/*/docs/devteam/run/supervisor-pane-role
    fi
    start_operator lost
    timeout 20 tmux list-windows -t =home -F '#{window_name}' 2>/dev/null | grep -qx hub || hub_window
    start_dashboards
    [ -e "$HOME/.box/stopping" ] || { rm -f "$owed"; start_recover; }
    note_srv
    continue
  fi
  # the same server, only the operator's window gone: just that comes back (nothing else was lost)
  if ! printf '%s\n' "$wins" | grep -qx operator; then
    note "the operator's window is gone (tmux server $srv): bringing it back"
    start_operator lost
  fi
  if [ -e "$owed" ]; then rm -f "$owed"; start_recover; fi
  timeout 20 tmux list-windows -t =home -F '#{window_name}' 2>/dev/null | grep -qx hub || hub_window
  panes=$(timeout 20 tmux list-panes -a -F '#{pane_id} #{pane_current_command}' 2>/dev/null) || continue
  for k in "$HOME"/code/*/docs/devteam/scripts/devteam.mjs; do
    r=${k%/docs/devteam/scripts/devteam.mjs}
    p=$(cat "$r/docs/devteam/run/supervisor-pane" 2>/dev/null) || continue
    case "$(printf '%s\n' "$panes" | awk -v p="$p" '$1 == p { print $2 }')" in
      ''|bash|-bash|sh|dash|zsh|fish) ;;
      *) echo "$r" ;;
    esac
  done > "$up.new" && mv "$up.new" "$up"
  # A supervisor back up is settled: it comes off the restore list, so stopping it later keeps it stopped.
  [ -s "$up" ] && [ -f "$up.boot" ] && {
    awk 'NR == FNR { u[$0]; next } { r = $0; sub(/^[0-9]+ /, "", r) } !(r in u)' "$up" "$up.boot" > "$up.left" 2>/dev/null
    if [ -s "$up.left" ]; then mv "$up.left" "$up.boot"; else rm -f "$up.boot" "$up.left"; fi
  }
done &
while :; do ttyd -d 3 -i lo -p 7681 -W -t macOptionClickForcesSelection=true -t fontSize=14 -t titleFixed=devteam tmux new-session -A -s home; sleep 1; done
EOF
# The port this image serves the machine's hub on, from its own kit (devteam-dev, above): a
# dashboard whose hub port it names leaves that port alone. It comes with the boot that starts the
# hub, so no image tells dashboards to step back without serving the hub itself.
ENV DEVTEAM_IMAGE_HUB=4320
# The platform stops this container when its memory reaches the cap, counting the page cache the
# kernel could still drop (2026-11-17: five restarts in an hour at 31 of 32 GB, 11 GB of it cache,
# while the kit counted 17). So the kit's memory ceiling, and machine status, count it too, all but
# the inactive cache the kernel drops first (the working set; devteam.mjs machineMemory). ENV, like
# the hub's port: the boot, dev's sessions and every dashboard get it (as_dev keeps the environment).
ENV DEVTEAM_MEMORY_COUNTS_CACHE=1
# Claude Code's "This session belongs to another account" check, off: cswap switches this box's
# active account whenever one runs low, and with the check on, every session begun under the old one
# stops at that dialog and its background subagents end mid-work. The boot also writes it into
# ~/.claude/settings.json (devteam-dev, account-dialog), and the kit passes it to every agent it starts.
ENV CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1

# What this image is, for the gateway's /box.json and box-status: the kit release it was cut at (the
# release-prep PR sets it, and box-pins verify checks it) and the tools' pins above. Late, so a new
# stamp rebuilds only what follows: the package's install for that release.
ARG DEVTEAM_RELEASE=v0.133.0
ENV DEVTEAM_KIT_RELEASE=$DEVTEAM_RELEASE \
    DEVTEAM_BOX_TOOLS="claude-code=$CLAUDE_CODE_VERSION claude-swap=$CLAUDE_SWAP_VERSION ccswap=$CCSWAP_VERSION codex=$CODEX_VERSION opencode=$OPENCODE_VERSION gh=$GH_VERSION ttyd=$TTYD_VERSION mise=$MISE_VERSION uv=$UV_VERSION"

# The build stops here unless dev, who every agent runs as, gets each tool at its pin, the launcher for
# cswap and claude-swap, no tool it could rewrite, and Codex's update switches off, and unless the steps
# above left no uv or npm cache (one a later step removes would still be in its layer). It prints the versions.
RUN <<'EOF'
set -e
for c in /root/.cache/uv /root/.npm/_cacache; do
  [ ! -e "$c" ] || { echo "box: a step left its cache in $c" >&2; exit 1; }
done
home=$(mktemp -d)
chown dev:dev "$home"
setpriv --reuid=dev --regid=dev --init-groups env HOME="$home" sh -e <<'DEV'
cd /
fail() { echo "box: $*" >&2; exit 1; }
for tool in $DEVTEAM_BOX_TOOLS; do
  p=${tool%%=*} pin=${tool#*=}
  case $p in claude-code) p=claude ;; claude-swap) p=cswap ;; esac
  said=$("$p" --version </dev/null 2>/dev/null) || fail "$p does not run"
  got=$(echo "$said" | grep -oE '[0-9]+(\.[0-9]+)+' | head -n 1)
  [ "$got" = "${pin#v}" ] || fail "$p is '$got', not $pin"
  echo "$p: $got"
done
for p in cswap claude-swap; do
  [ "$(readlink -f "$(command -v $p)")" = /usr/local/bin/cswap ] || fail "$p on the PATH is not the launcher"
done
# everything the tools are made of, but uv's empty lock files, which it leaves open to all
loose=$(find /usr/local/bin /usr/local/lib/node_modules /opt/claude-swap /opt/ccswap /opt/uv ! -type l ! -name .lock -writable -print -quit) || fail "could not look through the tools' folders"
[ -z "$loose" ] || fail "dev can write $loose"
codex features list </dev/null > "$HOME/features" 2>/dev/null || fail "codex does not list its features"
for f in in_app_updates daemon_auto_start; do
  grep -Eq "^$f .*false\$" "$HOME/features" || fail "Codex's $f is not off"
done
DEV
rm -rf "${home:?}"
du -sm /opt/ccswap /usr/local/lib/node_modules/@openai/codex /usr/local/lib/node_modules/@opencode/cli
EOF

# The kit's package: the stamped release, installed and checked by the kit's one install step
# (kit-install@2) into /opt/devteam/package. The hub, the box's commands and the gateway's hub page run from
# it (below). It never fails the build: a release not yet published (the release-prep PR's own build), a
# source that can't be reached or any refusal leaves no folder, the install's line in the build log says why,
# and the box runs the image's own kit. Run with no DEVTEAM_HOME and outside any repo, so the package's name
# and upstream are the kit's own. Then root's and readable by all, gw included; a folder that can't be made so
# is removed. After the stamp, so each stamp installs its own release (a redeploy of the same stamp may reuse
# this layer: clear the build cache). The install runs npm, whose cache goes in the same layer.
# The package and its signed provenance come from the release's GitHub files (kit-install@2), the only source
# (kit-2284); --source github says so and changes nothing.
RUN node /opt/devteam/kit/scripts/devteam.mjs package install --version "$DEVTEAM_RELEASE" --into /opt/devteam/package --source github \
 || echo "package: not installed; the box runs the image's kit"; \
 if [ -d /opt/devteam/package ]; then { chown -R root:root /opt/devteam/package && chmod -R u=rwX,go=rX /opt/devteam/package; } || rm -rf /opt/devteam/package; fi; \
 rm -rf "${HOME:-/root}/.npm"
# the last step that runs npm or uv is done: the build stops if either's cache is in the image
RUN for c in /root/.cache/uv /root/.npm; do [ ! -e "$c" ] || { echo "box: a step left its cache in $c" >&2; exit 1; }; done

# What the box runs (kit-package-dist's C5): /opt/devteam/cli.mjs, a link that the hub's window, the
# minute loop and the box's commands (box-recover, box-status, box-tell, box-alert, box-thread) run. It
# names the package's install above when its verified.json is v1, says both checks passed, and names this
# stamp and the kit's package: that package's scripts/cli.mjs for layout 2, its scripts/devteam.mjs (the
# whole script) for layout 1, a file inside the install. Anything else names the kit's own entry,
# scripts/cli.mjs where it is a file (the tree's; its devteam.mjs becomes the launcher, kit-966), else
# its scripts/devteam.mjs, and the build log says why. It never fails the build: a stamp not yet published
# (the release-prep PR's own build) runs the kit. Node runs a script from its real path, so the CLI's
# own folder is the one the link names a file in.
# The gateway's hub page is that install's hub app (DEVTEAM_HUB_APP); with no install, or one with no
# hub app (layout 1), the gateway serves its notice.
ENV DEVTEAM_HUB_APP=/opt/devteam/package/node_modules/@sanctuarycomputer/devteam/docs/devteam/apps/hub
RUN <<'EOF'
set -e
entry=$(DEVTEAM_STAMP="$DEVTEAM_RELEASE" /usr/local/bin/node <<'JS'
const fs = require('fs'), path = require('path');
const A = '/opt/devteam/package', NAME = '@sanctuarycomputer/devteam';
const stamp = String(process.env.DEVTEAM_STAMP ?? '').replace(/^v/, '');
const why = (w) => { console.error(`box: no verified install of ${NAME}@${stamp} to run (${w}); the box runs the kit`); };
let v;
try { v = JSON.parse(fs.readFileSync(path.join(A, 'verified.json'), 'utf8')); } catch (e) { why(e.code === 'ENOENT' ? 'no /opt/devteam/package/verified.json' : `verified.json: ${e.message}`); process.exit(0); }
if (!v || typeof v !== 'object' || v.v !== 1 || v.integrity_ok !== true || v.provenance_ok !== true) why('verified.json does not say both checks passed');
else if (v.name !== NAME) why(`verified.json names ${JSON.stringify(v.name)}`);
else if (v.version !== stamp) why(`verified.json names ${JSON.stringify(v.version)}, not the stamp`);
else if (v.layout !== 1 && v.layout !== 2) why(`verified.json's layout is ${JSON.stringify(v.layout)}`);
else {
  const f = path.join(A, 'node_modules', NAME, 'docs', 'devteam', 'scripts', v.layout === 2 ? 'cli.mjs' : 'devteam.mjs');
  let real = null;
  try { real = fs.realpathSync(f); } catch {}
  if (!real) why(`no ${f}`);
  else if (!real.startsWith(`${fs.realpathSync(A)}/`) || !fs.statSync(real).isFile()) why(`${f} is not a file inside the install`);
  else console.log(f);
}
JS
) || entry=
if [ -z "$entry" ]; then
  if [ -f /opt/devteam/kit/scripts/cli.mjs ]; then entry=/opt/devteam/kit/scripts/cli.mjs; else entry=/opt/devteam/kit/scripts/devteam.mjs; fi
fi
ln -sfn "$entry" /opt/devteam/cli.mjs
echo "box: the hub and the box's commands run $entry"
EOF

VOLUME /data
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/devteam-box"]
