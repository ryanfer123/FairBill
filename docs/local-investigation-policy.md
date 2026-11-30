# Local investigation policy experiment

The experiment runs only through the offline evaluation command. It is off unless passed `--enable-local-policy`. The default calls the existing V1 rules with hosted-safe evidence settings and model access disabled. The hosted API, Android suggestions and review alerts do not import the experiment.

The evaluator uses confirmed fictional invoices and supporting documents. It provides a typed menu of applicable V1 checks, two evidence requests and a stop action. The same deterministic prerequisites, verified tool functions and four-step budget apply across policies. Each result updates the facts for the next decision. A tool can run once per revision. Actual and returned revision mismatches, out-of-menu actions, timeouts and malformed responses are handled before another tool runs. If the model abstains in a genuinely ambiguous state, the hybrid mode allows one local Gemma attempt on that decision. Rules provide the fallback.

Models receive counts and named check states. The evaluator records action IDs, decision source, outcome and document/row locations. It leaves billing calculations to the existing V1 rules. An incomplete or stale run has no calculated scenario. An evidence request is a suggestion for the fictional patient. It never sends a message or retrieves a document.

## Reproduce

From the repository root, install the existing development dependencies and run the regular parity suite. From `server/`, use the server Python environment.

```sh
python -m pytest -q
python -m evals.run_investigation_policy
python -m evals.run_investigation_policy --enable-local-policy \
  --mode rules --mode bundled --output /tmp/fairbill-policy-baseline.json
```

The bundled baseline uses the existing mobile TypeScript rankers and their shipped weights. When a finding suggestion or document recommendation maps to a currently allowed investigation action, that action is preferred. Rules order the remaining cases where a mobile ranker has no recommendation. Its decision latency excludes TypeScript compilation and worker startup.

Use a separate Python 3.13 environment for the neural runtime. The versions for the entire installed environment are recorded in `server/evals/requirements-decide.txt`.

```sh
uv venv --python 3.13 /tmp/fairbill-decide-runtime
uv pip sync --python /tmp/fairbill-decide-runtime/bin/python evals/requirements-decide.txt
```

The model files used by each mode are pinned below. Prepare them in a dedicated temporary directory. The evaluator validates SHA-256 checksums before loading. The full Decide directory needs `config.json`, `encoder_config/config.json`, `special_tokens_map.json`, `tokenizer_config.json`, `tokenizer.json` and `model.safetensors`. The quantized mode needs only the original `tokenizer.json` from the first directory, plus `model_q4f16.onnx` and `model_q4f16.onnx_data` together in a second directory.

| Mode | Checkpoint |
| --- | --- |
| `gliner` | [Fastino GLiNER2.5-Decide F32 at 9d1bfb8](https://huggingface.co/fastino/GLiNER2.5-Decide/tree/9d1bfb848cd16d93ee56ccbc59cd92bf0f284d90) |
| `gliner-q4` | [Hugging Face Q4F16 export at 880d192](https://huggingface.co/onnx-community/GLiNER2.5-Decide-mobile-ONNX/tree/880d1921d315b44648c9f6c6fb6ea0b87dea2b62) |
| `gemma` | [Google Gemma 4 E2B q4_0 at 675cff4](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/tree/675cff42a74c774d6cb76f76d8eacb49b48c9b93), text-only, using [llama.cpp b12864](https://github.com/ggml-org/llama.cpp/releases/tag/b12864) |

```sh
python -m evals.run_investigation_policy --enable-local-policy --mode gliner \
  --gliner-python /tmp/fairbill-decide-runtime/bin/python \
  --gliner-dir /tmp/fairbill-decide --output /tmp/fairbill-decide-results.json

python -m evals.run_investigation_policy --enable-local-policy --mode gliner-q4 \
  --gliner-python /tmp/fairbill-decide-runtime/bin/python \
  --gliner-dir /tmp/fairbill-decide --gliner-onnx-dir /tmp/fairbill-decide-onnx \
  --output /tmp/fairbill-decide-q4-results.json

python -m evals.run_investigation_policy --enable-local-policy --mode gemma --mode hybrid \
  --gliner-python /tmp/fairbill-decide-runtime/bin/python --gliner-dir /tmp/fairbill-decide \
  --gemma-binary /tmp/llama-server --gemma-weights /tmp/gemma-4-E2B_q4_0-it.gguf \
  --output /tmp/fairbill-gemma-results.json
```

The held-out decisions and expected findings live in `server/evals/investigation_holdout.py`. They were fixed before neural scoring. Redundant checks are repeated or outside the predeclared useful set. A first action succeeds if it is in the case's acceptable set. Clean-case false flags count active questions on the three clean cases. Case latency includes only the review loop. GLiNER startup and peak worker RSS are reported separately. Gemma reports sampled RSS because its runtime is a separate process.

## Measured result

The recorded run used an Apple Silicon Mac with 8 GiB of RAM. It evaluated 14 fictional cases with 17 important checks. The GLiNER export ran locally on four CPU threads through ONNX Runtime 1.26.0.

| Policy | Acceptable first action | Important checks missed | Clean-case false flags | Redundant checks | Case p50 | Case p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rules | 14/14 | 0/17 | 0 | 0 | 0.106 ms | 0.259 ms |
| Bundled mobile rankers with rules fallback | 14/14 | 0/17 | 0 | 0 | 0.372 ms | 1.044 ms |
| GLiNER2.5-Decide Q4F16 | 3/14 | 17/17 | 0 | 0 | 404.509 ms | 620.944 ms |

GLiNER made 14 real decisions and chose Stop every time. There were no classifier timeouts or rules fallbacks in that run. Its peak worker RSS was 701.8 MiB. Startup, including checksum verification and model load, took 7.18 seconds. A separate smoke check correctly ranked positive and negative text, including when the negative case's label order was reversed. The zero false flags in the benchmark reflect the absence of checks. They provide no evidence of reliable investigation. Keep the neural policy off.

The mobile rankers selected 3 of 32 decisions. Rules selected the other 29. The default V1 run also matched every expected finding and withdrawal. The full-precision Decide and Gemma checkpoint transfers stalled or reset before the complete files could be verified. Full-precision Decide and Gemma/GLiNER hybrid inference remain unmeasured. The full-precision startup failure was exercised and all 32 decisions fell back to rules. Timeout and optional Gemma fallback exercised in tests used controlled local processes or stubs.

### Second lab order

At the first revision, the rules surfaced both the duplicate blood count question and the separate blood-draw quantity question. The printed total was ₹1,200, and the conditional scenario was ₹600. At the next revision, the second confirmed order at `service-b`, row `second`, page 1, line 1 supported the repeated charge. The duplicate question was withdrawn. The four billed blood draws and two documented blood draws still produced a ₹100 question, yielding a conditional scenario of ₹1,100. The total remained ₹1,200. Both rules baselines reproduced this result. GLiNER stopped before either check, and its run published no calculated scenario.

### Verification and files

`scripts/verify-fairbill-parity.sh` passed 157 backend tests, 42 mobile tests and TypeScript checking. The 14 experiment tests cover the flag-off default, incomplete results, missing and conflicting evidence, stale revisions and decisions, invalid and repeated actions, a model timeout, optional fallback, and evidence verification.

- `server/evals/investigation_policy.py` contains the menu, revision gates, bounded loop and evidence checks.
- `server/evals/investigation_holdout.py` and `server/evals/run_investigation_policy.py` define the fixtures and measure the policies.
- `server/evals/bundled_ranker.cjs`, `server/evals/local_policy_models.py` and `server/evals/requirements-decide.txt` connect the shipped rankers and the pinned local runtimes.
- `server/tests/test_investigation_policy.py` contains the regression tests.
