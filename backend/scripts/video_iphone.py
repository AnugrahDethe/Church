"""Windows private Wi-Fi relay for local phone testing."""
import ipaddress
import json
import subprocess
import time
from pathlib import Path

import httpx
import psutil

HOME = Path(__file__).resolve().parents[1] / ".local-video"
MARKER = HOME / "iphone.json"
CONFIG = HOME / "iphone.yaml"
NETWORK = """$ErrorActionPreference='Stop'; Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Private' -and $_.InterfaceAlias -like 'Wi-Fi*' } | ForEach-Object { Get-NetIPAddress -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4 | Select-Object -ExpandProperty IPAddress }"""


def network():
    addresses = subprocess.check_output(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", NETWORK], text=True)
    for addr in addresses.split():
        ip = ipaddress.IPv4Address(addr)
        if any(ip in ipaddress.ip_network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
            return addr
    raise RuntimeError("Connect to trusted private Wi-Fi for iPhone testing.")


def main():
    ip = network()
    if MARKER.exists():
        if psutil.pid_exists(json.loads(MARKER.read_text())["pid"]):
            raise RuntimeError("A test server is already running.")
        MARKER.unlink()
    _, separator, keys = (HOME / "local.yaml").read_text().partition("\nkeys:")
    if not separator:
        raise RuntimeError("Missing local LiveKit credentials.")
    try:
        CONFIG.write_text(f"""port: 7890
bind_addresses: ["127.0.0.1", "{ip}"]
rtc:
  tcp_port: 0
  udp_port: 7892
  use_external_ip: false
  node_ip: {ip}
  enable_loopback_candidate: true
  ips:
    includes: ["127.0.0.0/8", "{ip}/32"]
keys:{keys}""")
        server = subprocess.Popen([str(HOME / "livekit-server.exe"), "--config", str(CONFIG)],
                                  creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            while server.poll() is None:
                time.sleep(4)
                if network() != ip:
                    raise RuntimeError("The private network changed.")
                httpx.get("http://127.0.0.1:7890", timeout=2.5, trust_env=False).raise_for_status()
                if not MARKER.exists() and server.poll() is None:
                    MARKER.write_text(json.dumps(dict(ip=ip, pid=server.pid)))
                    print(f"MyChurchly Wi-Fi test server ready at {ip}. Keep this terminal open.")
        finally:
            if server.poll() is None:
                server.terminate()
            server.wait()
    finally:
        MARKER.unlink(missing_ok=True)
        CONFIG.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
