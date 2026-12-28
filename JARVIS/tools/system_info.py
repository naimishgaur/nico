"""System monitoring snapshot via psutil (macOS-compatible)."""
from __future__ import annotations

import time
from datetime import datetime

import psutil


def snapshot() -> dict:
    cpu = psutil.cpu_percent(interval=0.1)
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    battery = psutil.sensors_battery()
    boot = datetime.fromtimestamp(psutil.boot_time())
    uptime_s = int(time.time() - psutil.boot_time())
    try:
        net = psutil.net_io_counters()
        net_ok = net is not None
    except Exception:
        net_ok = False
    return {
        "cpu_percent": cpu,
        "ram_percent": mem.percent,
        "ram_used_gb": round(mem.used / 1e9, 1),
        "ram_total_gb": round(mem.total / 1e9, 1),
        "disk_percent": disk.percent,
        "disk_free_gb": round(disk.free / 1e9, 1),
        "battery_percent": battery.percent if battery else None,
        "battery_charging": bool(battery and battery.power_plugged) if battery else None,
        "network_ok": net_ok,
        "uptime": f"{uptime_s // 3600}h {(uptime_s % 3600) // 60}m",
        "boot_time": boot.strftime("%Y-%m-%d %H:%M"),
        "now": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }


def describe_system() -> str:
    s = snapshot()
    battery = (
        f"{s['battery_percent']:.0f}% ({'charging' if s['battery_charging'] else 'on battery'})"
        if s["battery_percent"] is not None
        else "not reported"
    )
    return (
        f"CPU {s['cpu_percent']:.0f}%, RAM {s['ram_percent']:.0f}% "
        f"({s['ram_used_gb']} of {s['ram_total_gb']} GB), disk {s['disk_percent']:.0f}% used "
        f"({s['disk_free_gb']} GB free), battery {battery}, network "
        f"{'connected' if s['network_ok'] else 'unavailable'}, uptime {s['uptime']}."
    )
