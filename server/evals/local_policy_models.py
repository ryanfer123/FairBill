"""Offline model adapters for the fictional investigation benchmark."""

import hashlib
import json
import os
from pathlib import Path
import resource
import select
import socket
from subprocess import DEVNULL, PIPE, Popen, run
import sys
from time import monotonic, sleep
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener

DECIDE_FILES = {
    "model.safetensors": "40a5a23ff860dc3dff426cecd1048cacdd29c648c96db209dad818e9686dc997",
    "config.json": "501c6579278518e72dbba5a1f248b421dd5bfb13600db45d86c94c224368670b",
    "encoder_config/config.json": "bd32f1484ba5a199f7a63df44df3814b839fffcf6e64478323c4689868ef6015",
    "special_tokens_map.json": "84ea70143f533d7e99b393d87f20010887a9ac2cba955828ef313886e4e83f4f",
    "tokenizer_config.json": "323199a4e946039410899f3779f2aa3eaef1500213c512727ad0f623d4f21309",
    "tokenizer.json": "3ad87d9ffe669147063e70850927dd2da90249e2acc5c8527f1eb65df467bcc8",
}
ONNX_FILES = {
    "model_q4f16.onnx": "99a4e4c57fb15095a7e0aada14303d3d4f4ae0c3ce09c7b456a444bc2aff0dc2",
    "model_q4f16.onnx_data": "602b28f32ad602d84355de99deb3dcd549386a7ef3b8ab9c3bc4e9911e918974",
}
GEMMA_SHA = "fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634"


def check_file(path, digest):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != digest:
            raise ValueError(f"Checksum mismatch for {path.name}")


class JsonWorker:
    def __init__(self, args, *, env=None, startup=None, stderr=DEVNULL):
        self.startup_ms = 0
        start = monotonic()
        self.proc = Popen(args, stdin=PIPE, stdout=PIPE, stderr=stderr, env=env)
        self.output = bytearray()
        if startup is not None:
            try:
                self.metadata = self.receive(startup)
                if self.metadata.get("ready") is not True:
                    raise ValueError("Local worker did not start")
            except BaseException:
                self.close()
                raise
        self.startup_ms = round((monotonic() - start) * 1000, 1)

    def receive(self, seconds):
        deadline = monotonic() + seconds
        fd = self.proc.stdout.fileno()
        while b"\n" not in self.output:
            left = deadline - monotonic()
            if left <= 0 or not select.select([fd], [], [], left)[0]:
                raise TimeoutError("Local model deadline")
            data = os.read(fd, 4096)
            if not data or len(self.output) + len(data) > 16384:
                raise ValueError("Local worker reply is missing or too large")
            self.output.extend(data)
        line, self.output = self.output.split(b"\n", 1)
        result = json.loads(line)
        if not isinstance(result, dict):
            raise ValueError("Malformed worker response")
        return result

    def exchange(self, item, seconds):
        try:
            self.proc.stdin.write(json.dumps(item).encode() + b"\n")
            self.proc.stdin.flush()
            return self.receive(seconds)
        except (TimeoutError, ValueError, OSError):
            self.close()  # Never let a late worker response answer the next step.
            raise

    def close(self):
        if self.proc.poll() is None:
            self.proc.kill()
        self.proc.wait()
        self.proc.stdin.close()
        self.proc.stdout.close()


class Decide:
    def __init__(self, python, checkpoint, *, onnx=None, stderr=DEVNULL):
        args = [python, __file__, str(checkpoint)]
        if onnx is not None:
            args.append(str(onnx))
        self.worker = JsonWorker(
            args, startup=90, stderr=stderr,
            env={**os.environ, "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1",
                 "HF_HUB_DISABLE_TELEMETRY": "1", "HF_HUB_DISABLE_IMPLICIT_TOKEN": "1"},
        )
        self.rss = self.worker.metadata["peak_rss_mib"]
        self.startup_ms = self.worker.startup_ms

    def __call__(self, menu):
        from .investigation_policy import Decision, LABELS

        labels = {LABELS[action]: action for action in menu.actions}
        reply = self.worker.exchange({"facts": menu.facts, "labels": list(labels)}, 6)
        reported = reply.get("peak_rss_mib")
        result = reply.get("label")
        if type(reported) not in (int, float) or (result is not None and not isinstance(result, str)):
            raise ValueError("Malformed Decide result")
        self.rss = max(self.rss, reported)
        if result is None:
            return None
        return Decision(menu.revision, labels.get(result, "invalid"))

    def close(self):
        self.worker.close()


class Gemma:
    def __init__(self, binary, weights, stderr=DEVNULL, threads=4):
        check_file(weights, GEMMA_SHA)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        self.origin = f"http://127.0.0.1:{port}"
        self.opener = build_opener(ProxyHandler({}))
        start = monotonic()
        self.proc = Popen([binary, "-m", weights, "--host", "127.0.0.1", "--port", str(port),
                           "-c", "1024", "-np", "1", "-t", str(threads), "-ngl", "0",
                           "--reasoning", "off", "--no-webui"], stdout=DEVNULL, stderr=stderr)
        try:
            while monotonic() - start < 90 and self.proc.poll() is None:
                try:
                    with self.opener.open(self.origin + "/health", timeout=1):
                        break
                except (OSError, URLError):
                    sleep(0.25)
            else:
                raise RuntimeError("Local Gemma failed to start")
        except BaseException:
            self.close()
            raise
        self.startup_ms = round((monotonic() - start) * 1000, 1)
        self.rss = 0

    def __call__(self, menu):
        from .investigation_policy import Decision, LABELS

        schema = {"type": "object", "properties": {"action": {"type": "string", "enum": menu.actions}},
                  "required": ["action"], "additionalProperties": False}
        options = "\n".join(f"{action}: {LABELS[action]}" for action in menu.actions)
        facts = "\n".join(menu.facts)
        prompt = ("Choose the next useful check. Prefer resolving an open evidence question before stopping. "
                  "Ask for a document only when it is needed. Use only the given action IDs.\n"
                  f"{facts}\nAvailable actions:\n{options}")
        payload = {"messages": [{"role": "user", "content": prompt}], "max_tokens": 32,
                   "temperature": 0, "chat_template_kwargs": {"enable_thinking": False},
                   "response_format": {"type": "json_schema", "schema": schema}}
        request = Request(self.origin + "/v1/chat/completions", json.dumps(payload).encode(),
                          {"Content-Type": "application/json"}, method="POST")
        try:
            with self.opener.open(request, timeout=8) as response:
                reply = json.loads(response.read(16385))
        except (TimeoutError, ValueError, OSError):
            self.close()
            raise
        sample = run(["ps", "-o", "rss=", "-p", str(self.proc.pid)], capture_output=True).stdout.strip()
        if sample.isdigit():
            self.rss = max(self.rss, round(int(sample) / 1024, 1))  # Sampled, not process peak.
        try:
            result = json.loads(reply["choices"][0]["message"]["content"])
        except (KeyError, IndexError, TypeError, ValueError):
            return None
        if not isinstance(result, dict) or set(result) != {"action"} or not isinstance(result["action"], str):
            return Decision(menu.revision, "invalid")
        return Decision(menu.revision, result["action"])

    def close(self):
        if self.proc.poll() is None:
            self.proc.kill()
        self.proc.wait()


def _load_decide(checkpoint):
    # The reviewed checkpoint data cannot supply executable code.
    for name, digest in DECIDE_FILES.items():
        check_file(checkpoint / name, digest)
    allowed = set(DECIDE_FILES)
    if {str(path.relative_to(checkpoint)) for path in checkpoint.rglob("*") if path.is_file()} != allowed:
        raise ValueError("Use a dedicated directory containing only the pinned Decide files")
    import torch
    from gliner2 import AutoExtractor

    torch.set_num_threads(4)
    model = AutoExtractor.from_pretrained(str(checkpoint), local_files_only=True)
    model.eval()

    def score(text, labels):
        with torch.inference_mode():
            return model.classify_text(text, {"next useful investigation action": {
                "labels": labels, "multi_label": True}},
                threshold=0.25, include_confidence=True,
            )["next useful investigation action"] or []
    return score


def _load_onnx(checkpoint, graph):
    for name, digest in ONNX_FILES.items():
        check_file(graph / name, digest)
    tokenizer_path = checkpoint / "tokenizer.json"
    check_file(tokenizer_path, DECIDE_FILES["tokenizer.json"])

    import numpy as np
    import onnxruntime as ort
    from gliner2.processor import SchemaTransformer
    from transformers import PreTrainedTokenizerFast

    processor = SchemaTransformer(tokenizer=PreTrainedTokenizerFast(tokenizer_file=str(tokenizer_path)))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.log_severity_level = 3
    session = ort.InferenceSession(str(graph / "model_q4f16.onnx"), sess_options=options,
                                   providers=["CPUExecutionProvider"])

    def score(text, labels):
        schema = processor._transform_schema("next useful investigation action", labels, processor.L_TOKEN)
        words = processor._tokenize_text(processor._normalize_text(text))
        encoded = processor._format_input_with_mapping([schema], words)
        positions = encoded["schema_special_positions"][0][1:]  # Skip the [P] slot.
        ids = np.asarray([encoded["input_ids"]], dtype=np.int64)
        if len(positions) != len(labels) or ids.shape[1] > 512:
            return []
        logits, = session.run(["logits"], {"input_ids": ids, "attention_mask": np.ones_like(ids),
                                           "marker_positions": np.asarray([positions], dtype=np.int64)})
        values = np.asarray(logits[0], dtype=np.float64)
        if values.shape != (len(labels),) or not np.all(np.isfinite(values)):
            return []
        # Match the sigmoid ranking transform in the unquantized multilabel path.
        scores = 1 / (1 + np.exp(-np.clip(values, -70, 70)))
        return [{"label": label, "confidence": float(value)} for label, value in zip(labels, scores)
                if value >= 0.25]
    return score


def _worker(checkpoint, graph=None):
    import contextlib
    with contextlib.redirect_stdout(sys.stderr):
        score = _load_decide(checkpoint) if graph is None else _load_onnx(checkpoint, graph)

    def memory():
        rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return round(rss / (1024**2 if sys.platform == "darwin" else 1024), 1)

    print(json.dumps({"ready": True, "peak_rss_mib": memory()}), flush=True)
    for line in sys.stdin:
        state = json.loads(line)
        with contextlib.redirect_stdout(sys.stderr):
            values = score("\n".join(state["facts"]), state["labels"])
        ordered = sorted(values, key=lambda item: -item["confidence"])
        # Scores only rank candidates. A small raw gap is an abstention.
        label = ordered[0]["label"] if ordered and (
            len(ordered) == 1 or ordered[0]["confidence"] - ordered[1]["confidence"] >= 0.08) else None
        print(json.dumps({"label": label, "peak_rss_mib": memory()}), flush=True)


if __name__ == "__main__":
    _worker(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) == 3 else None)
