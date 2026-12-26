"""Windows-only Studio guardian. Reads setup once, never gets prompt or user text."""
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import re
import socket
import struct
import subprocess
import sys


class Limits(c.Structure):
    _fields_ = [
        ("process_time", c.c_longlong), ("job_time", c.c_longlong),
        ("flags", w.DWORD), ("min_working", c.c_size_t), ("max_working", c.c_size_t),
        ("active", w.DWORD), ("affinity", c.c_size_t), ("priority", w.DWORD),
        ("scheduling", w.DWORD),
    ]


class Extended(c.Structure):
    _fields_ = [("basic", Limits), ("io", c.c_ulonglong * 6),
                ("memory", c.c_size_t * 4)]


def own_job():
    # The non-inheritable job handle stays open in this small guardian until
    # process teardown. No parent or unrelated service is ever put into it.
    kernel = c.WinDLL("kernel32", use_last_error=True)

    def api(name, result, *args):
        function = getattr(kernel, name)
        function.argtypes, function.restype = args, result
        return function

    create = api("CreateJobObjectW", w.HANDLE, c.c_void_p, w.LPCWSTR)
    set_limit = api("SetInformationJobObject", w.BOOL, w.HANDLE, c.c_int, c.c_void_p, w.DWORD)
    assign = api("AssignProcessToJobObject", w.BOOL, w.HANDLE, w.HANDLE)
    current = api("GetCurrentProcess", w.HANDLE)
    job = create(None, None)
    limits = Extended()
    limits.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if not job or not set_limit(job, 9, c.byref(limits), c.sizeof(limits)):
        raise OSError("job")
    if not assign(job, current()):
        raise OSError("assignment")
    return job


def owns_connection(pid, server_port, client_port):
    # Only the server half of this specific, already connected loopback socket.
    # AF_INET, TCP_TABLE_OWNER_PID_CONNECTIONS. Never log or return any rows.
    query = c.WinDLL("iphlpapi").GetExtendedTcpTable
    query.argtypes = [c.c_void_p, c.POINTER(w.DWORD), w.BOOL, w.ULONG, c.c_int, w.ULONG]
    query.restype = w.DWORD
    size = w.DWORD(0)
    data = None
    for _ in range(4):
        result = query(data, c.byref(size), False, socket.AF_INET, 4, 0)
        if result == 122 and 4 <= size.value <= 16 * 1024 * 1024:
            data = c.create_string_buffer(size.value)
            continue
        if result or data is None:
            return False
        count, = struct.unpack_from("<I", data)
        if count > (len(data) - 4) // 24:
            return False
        loop = struct.unpack("<I", socket.inet_aton("127.0.0.1"))[0]
        for i in range(count):
            state, loc, lp, remote, rp, owner = struct.unpack_from("<6I", data, 4 + i * 24)
            if (state == 5 and loc == remote == loop and  # MIB_TCP_STATE_ESTAB
                    socket.ntohs(lp & 65535) == server_port and
                    socket.ntohs(rp & 65535) == client_port):
                return owner == pid
        return False
    return False


def main():
    if sys.platform != "win32" or c.sizeof(c.c_void_p) != 8 or c.sizeof(Extended) != 144:
        return 2
    job = own_job()
    if not job:
        return 2
    print("READY", flush=True)
    # Starting the helper alone never starts a model. EOF is cancellation.
    line = sys.stdin.buffer.readline(16384)
    if not line:
        return 0
    launch = json.loads(line.decode("utf-8"))
    server, args, access = Path(launch["server"]), launch["args"], launch["access"]
    if (not server.is_absolute() or server.name != "llama-server.exe" or
            not re.fullmatch("[a-f0-9]{48}", access) or not isinstance(args, list) or
            args[2:5] != ["--host", "127.0.0.1", "--port"] or "--offline" not in args):
        return 2
    env = {k: os.environ[k] for k in ("SystemRoot", "WINDIR", "TEMP", "TMP", "LOCALAPPDATA",
                                     "USERPROFILE", "SystemDrive", "LANG") if k in os.environ}
    env["LLAMA_API_KEY"] = access
    null = subprocess.DEVNULL
    flags = subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS
    child = subprocess.Popen([str(server), *args], cwd=server.parent, env=env, shell=False,
                             stdin=null, stdout=null, stderr=null, close_fds=True, creationflags=flags)
    try:
        print("START", child.pid, flush=True)
        # Only the parent owns the write end. It closes on stop, window close,
        # CLI death or uncaught exception, including during loading or generation.
        while True:
            command = sys.stdin.buffer.readline(32)
            if not command:
                break
            if not re.fullmatch(rb"PEER [1-9][0-9]{0,4}\n", command):
                return 2
            client = int(command[5:])
            ok = (client <= 65535 and child.poll() is None and
                  owns_connection(child.pid, int(args[5]), client) and child.poll() is None)
            if not ok:
                print("DENY", flush=True)
                break
            print("OWN", client, flush=True)
    finally:
        if child.poll() is None:
            child.terminate()
        child.wait(timeout=3)
    print("STOPPED", flush=True)
    return 0


if __name__ == "__main__":
    try:
        code = main()
    except Exception:
        # Never forward the command, paths, environment or runtime output.
        code = 1
    sys.exit(code)
