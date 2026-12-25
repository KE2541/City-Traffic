#!/usr/bin/env bash
set -euo pipefail

APP_USER="${APP_USER:-trafficapp}"
SSH_PUBLIC_KEY="${SSH_PUBLIC_KEY:-}"
SSH_CIDR="${SSH_CIDR:-0.0.0.0/0}"
BAN_TIME="${BAN_TIME:-30m}"
MAX_RETRY="${MAX_RETRY:-3}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this script as root." >&2
  exit 1
fi

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  openssh-server unattended-upgrades apt-listchanges fail2ban ufw

cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Download-Upgradeable-Packages "1";
APT::Periodic::AutocleanInterval "7";
APT::Periodic::Unattended-Upgrade "1";
EOF

cat > /etc/apt/apt.conf.d/50unattended-upgrades <<'EOF'
Unattended-Upgrade::Allowed-Origins {
    "${distro_id}:${distro_codename}-security";
    "${distro_id}:${distro_codename}-updates";
};
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
EOF
systemctl enable --now unattended-upgrades

id -u "$APP_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$APP_USER"

if [[ -n "$SSH_PUBLIC_KEY" ]]; then
  install -d -m 700 -o "$APP_USER" -g "$APP_USER" "/home/$APP_USER/.ssh"
  printf '%s\n' "$SSH_PUBLIC_KEY" > "/home/$APP_USER/.ssh/authorized_keys"
  chmod 600 "/home/$APP_USER/.ssh/authorized_keys"
  chown -R "$APP_USER:$APP_USER" "/home/$APP_USER/.ssh"
fi

install -d -m 755 /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/99-city-traffic-hardening.conf <<'EOF'
PubkeyAuthentication yes
PasswordAuthentication no
PermitEmptyPasswords no
PermitRootLogin no
ChallengeResponseAuthentication no
KbdInteractiveAuthentication no
X11Forwarding no
EOF
sshd -t
systemctl reload ssh

cat > /etc/fail2ban/jail.d/city-traffic.conf <<EOF
[DEFAULT]
bantime = ${BAN_TIME}
findtime = 10m
maxretry = ${MAX_RETRY}
backend = systemd

[sshd]
enabled = true
EOF
systemctl enable --now fail2ban
systemctl reload fail2ban || true

ufw default deny incoming
ufw default allow outgoing
ufw allow from "$SSH_CIDR" to any port 22 proto tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "Host hardening applied. Verify SSH access before disconnecting."
