"""Expose only the test gateway on host loopback for a disposable emulator."""
import os
from pathlib import Path
import select
import socket
import sys
import threading
import time

case = Path(sys.argv[1])
assert case.name in ("phone", "old-app", "old-server")
assert case.resolve() == case and case.is_dir() and case.stat().st_uid == os.getuid()
assert case.stat().st_mode & 0o777 == 0o700
os.chdir(case)
gateway = Path("phone.sock")
done = case / "end"
abort = case / "abort"


def forward(client):
    try:
        with client, socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as server:
            assert gateway.is_socket()
            server.connect(str(gateway))
            # The gateway always sends Connection: close. Let the response
            # through even if the phone has closed its end for writing.
            peers = {client: server, server: client}
            while peers:
                readable, _, _ = select.select(list(peers), [], [], 60)
                if not readable:
                    raise TimeoutError()
                for source in readable:
                    chunk = source.recv(65536)
                    if chunk:
                        peers[source].sendall(chunk)
                    elif source is server:
                        return
                    else:
                        peers.pop(source).shutdown(socket.SHUT_WR)
    except (OSError, AssertionError) as error:
        print("Fixture relay closed", type(error).__name__, flush=True)
        abort.touch()


def serve(listener):
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    listener.bind(("127.0.0.1", 42875))
    listener.listen(4)
    listener.settimeout(0.3)
    with os.fdopen(3, "w") as ready:
        print("bound", file=ready)

    start = time.monotonic()
    while not gateway.is_socket():
        if done.exists() or abort.exists() or time.monotonic() - start > 150:
            raise TimeoutError("No fixture gateway")
        time.sleep(0.1)

    print("Loopback bridge ready", flush=True)
    threads = []
    while not done.exists() and not abort.exists():
        if time.monotonic() - start > 1280:
            raise TimeoutError("Phone trial did not finish")
        try:
            client, peer = listener.accept()
        except TimeoutError:
            continue
        assert peer[0] == "127.0.0.1" and len(threads) < 100
        thread = threading.Thread(target=forward, args=(client,), daemon=True)
        threads.append(thread)
        thread.start()
    for thread in threads:
        thread.join(2)
    assert all(not thread.is_alive() for thread in threads) and not abort.exists()


try:
    with socket.socket() as listener:
        serve(listener)
except Exception:
    abort.touch()
    raise
