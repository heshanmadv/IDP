#!/usr/bin/env bash
# Installs kind, kubectl, helm, terraform and argocd into ~/idp/bin (no sudo, nothing system-wide).
# Run ON THE SERVER:  bash install-tools.sh
# Safe to re-run: existing binaries are replaced by the latest release.
set -euo pipefail

BIN="$HOME/idp/bin"
mkdir -p "$BIN"

case "$(uname -m)" in
  x86_64)  ARCH=amd64 ;;
  aarch64) ARCH=arm64 ;;
  *) echo "unsupported CPU: $(uname -m)"; exit 1 ;;
esac

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
trap 'echo "FAILED at line $LINENO - copy this message to me"' ERR

echo "-> kubectl"
KVER="$(curl -fsSL https://dl.k8s.io/release/stable.txt)"
curl -fsSL -o "$tmp/kubectl" "https://dl.k8s.io/release/${KVER}/bin/linux/${ARCH}/kubectl"
echo "$(curl -fsSL "https://dl.k8s.io/release/${KVER}/bin/linux/${ARCH}/kubectl.sha256")  $tmp/kubectl" | sha256sum --check --quiet
install -m 0755 "$tmp/kubectl" "$BIN/kubectl"

echo "-> kind"
curl -fsSL -o "$tmp/kind" "https://github.com/kubernetes-sigs/kind/releases/latest/download/kind-linux-${ARCH}"
install -m 0755 "$tmp/kind" "$BIN/kind"

echo "-> helm"
HVER="$(curl -fsSL https://get.helm.sh/helm-latest-version 2>/dev/null || true)"
if [[ ! "$HVER" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  HVER="$(curl -fsSL https://api.github.com/repos/helm/helm/releases/latest | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p')"
fi
echo "   helm ${HVER}"
curl -fsSL -o "$tmp/helm.tgz" "https://get.helm.sh/helm-${HVER}-linux-${ARCH}.tar.gz"
tar -xzf "$tmp/helm.tgz" -C "$tmp"
install -m 0755 "$tmp/linux-${ARCH}/helm" "$BIN/helm"

echo "-> terraform"
TVER="$(curl -fsSL https://checkpoint-api.hashicorp.com/v1/check/terraform | sed -n 's/.*"current_version":"\([^"]*\)".*/\1/p')"
curl -fsSL -o "$tmp/tf.zip" "https://releases.hashicorp.com/terraform/${TVER}/terraform_${TVER}_linux_${ARCH}.zip"
if command -v unzip >/dev/null; then
  unzip -qo "$tmp/tf.zip" terraform -d "$tmp"
else
  python3 -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extract('terraform', sys.argv[2])" "$tmp/tf.zip" "$tmp"
fi
install -m 0755 "$tmp/terraform" "$BIN/terraform"

echo "-> argocd CLI"
curl -fsSL -o "$tmp/argocd" "https://github.com/argoproj/argo-cd/releases/latest/download/argocd-linux-${ARCH}"
install -m 0755 "$tmp/argocd" "$BIN/argocd"

# put ~/idp/bin on PATH for future logins (once)
if ! grep -q 'idp/bin' "$HOME/.bashrc" 2>/dev/null; then
  echo 'export PATH="$HOME/idp/bin:$PATH"   # IDP tools' >> "$HOME/.bashrc"
  echo "(added ~/idp/bin to PATH in ~/.bashrc - run: source ~/.bashrc)"
fi

echo
echo "Installed into $BIN:"
"$BIN/kubectl" version --client 2>/dev/null | head -1
"$BIN/kind" version
"$BIN/helm" version --short
"$BIN/terraform" version | head -1
"$BIN/argocd" version --client --short 2>/dev/null || "$BIN/argocd" version --client | head -1
