# Local investigation policy experiment

The experiment runs from the offline evaluation command. It requires `--enable-local-policy`. The default calls the existing V1 rules with hosted-safe evidence settings and model access disabled. The hosted API, Android suggestions and review alerts do not import the experiment.

Gemma receives the typed action menu only when there is more than one substantive next action or confirmed evidence conflicts. Routine decisions use rules. Each result updates the facts for the next decision, with at most four steps and one execution per check in a revision. Rules verify evidence, amounts and revisions. An unavailable model, timeout, malformed answer or stale action preserves the rules fallback. An early stop with unchecked work has no calculated scenario.

Models receive counts and named check states. Traces record action IDs, source, outcomes and document or row locations. Evidence requests are suggestions for the fictional patient. They never send a message or fetch a document.

GLiNER support was removed after its quantized run stopped in all 14 cases and missed all 17 important checks. The [earlier report](https://github.com/ryanfer123/FairBill/blob/5d32daecb50933d475f09e53edc3a1abae21db6d/docs/local-investigation-policy.md) preserves those measurements.

## Reproduce

From the repository root, use the existing dependencies and run `bash scripts/verify-fairbill-parity.sh`. From `server/`, use the server Python environment. Gemma uses the standard library and an independently supplied llama.cpp binary. No Python model package is required.

```sh
python -m evals.run_investigation_policy
python -m evals.run_investigation_policy --enable-local-policy \
  --mode rules --mode bundled --output /tmp/fairbill-rules.json
```

The bundled baseline invokes the shipped mobile TypeScript rankers and weights. When no recommendation maps to the current allowed actions, rules order the candidates.

Supply a local [llama.cpp b12864](https://github.com/ggml-org/llama.cpp/releases/tag/b12864) `llama-server` and checksum-pinned GGUF checkpoints. Each checkpoint runs alone. The evaluator checks its SHA-256 before starting, then runs E4B before E2B regardless of argument order. Either checkpoint can be supplied independently.

| Variant | Comparison checkpoint | Size in bytes |
| --- | --- | ---: |
| E4B | [Unsloth UD-IQ2_M at bfc15c3](https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF/blob/bfc15c382204943c3a8fff0c750b94ae2364d7a3/gemma-4-E4B-it-UD-IQ2_M.gguf) | 3,545,083,008 |
| E2B | [Unsloth UD-IQ2_M at 0314792](https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/blob/0314792d7f1f7e229411f620751375812bb9faf2/gemma-4-E2B-it-UD-IQ2_M.gguf) | 2,290,860,128 |

```sh
python -m evals.run_investigation_policy --enable-local-policy \
  --mode rules --mode bundled --mode gemma \
  --gemma-binary /tmp/llama-server --gemma-backend metal --gemma-request-timeout 30 \
  --gemma-checkpoint E4B /tmp/gemma-4-E4B-it-UD-IQ2_M.gguf \
    ae7c1bd7867d2037c3d5b281c151319380a00f9f9f8de2cc8b507aef5d6a31b9 \
  --gemma-checkpoint E2B /tmp/gemma-4-E2B-it-UD-IQ2_M.gguf \
    3d95ada2a122c9c0b42803317239b64b262ac9226a307ff895b3d87eec0c2acd \
  --output /tmp/fairbill-gemma-comparison.json
```

Both variants use text only, full Apple Metal offload, four host threads, a 1,024-token context and one worker slot. The prompt, menu, JSON schema and four-step budget are identical. The default request deadline is eight seconds. The measured comparison raises both deadlines to 30 seconds to capture the latency of completed decisions. The preliminary CPU-only E4B request timed out even at 30 seconds, so both measured runs use Metal. Latency includes case handling and inference. Process-cold latency adds integrity verification and startup to the first case that calls Gemma. Warm metrics use subsequent cases that actually make a Gemma request. Filesystem caching is uncontrolled. Peak sampled RSS uses the largest process RSS observed at 100 ms intervals. It is not an exact allocation peak and excludes the evaluator process and any Metal allocations that are not reflected in process RSS.

The held-out inputs and acceptable actions in `server/evals/investigation_holdout.py` were fixed before scoring. Clean-case false flags count active questions on three clean cases. Redundant checks are repeated or outside the predeclared useful set. A model earns a recommendation only if it materially improves the decisions without increasing false flags or redundant checks. For this local comparison, the practical limits are 15 seconds process-cold, 8 seconds warm-case p95, and 4.5 GiB peak sampled RSS. Samsung performance requires a separate measurement.

## Gemma comparison

The measured runs used an Apple M2 with 8 GiB of unified memory, llama.cpp b12864 and the matching UD-IQ2_M exports.

| Policy | Acceptable first action | Important checks missed | Clean false flags | Redundant checks | Usable Gemma decisions | Process-cold first case | Warm Gemma case p50 / p95 | Peak sampled RSS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rules | 14/14 | 0/17 | 0 | 0 | — | — | 0.118 / 0.275 ms for all cases | — |
| Mobile rankers and rules | 14/14 | 0/17 | 0 | 0 | — | — | 0.408 / 1.033 ms for all cases | — |
| E4B and rules | 14/14 | 0/17 | 0 | 0 | 5/10 | 12.39 s | 4.46 / 9.81 s | 1,610 MiB |
| E2B and rules | 14/14 | 0/17 | 0 | 0 | 4/10 | 6.59 s | 2.21 / 4.65 s | 1,786 MiB |

Each Gemma variant attempted 10 ambiguous decisions across five cases. The warm comparison has four cases per variant. An unusable answer fell back to rules. Both paths preserved the second lab order result. The added service order withdrew the duplicate question, the separate ₹100 quantity question remained, and the conditional amount moved from ₹600 to ₹1,100 on the ₹1,200 invoice.

E4B missed the 8-second warm latency target and did not improve the case outcomes. E2B met the local performance targets and is the candidate for a separate adapter pilot. Its usable-answer rate is 40%. Keep rules as the default. The RSS figures are sampled host process values. They do not establish relative total unified-memory usage.

The flag-off run and missing-checkpoint fallback were also exercised. The parity suite passed 159 backend tests, 42 mobile tests and TypeScript checks. The experiment was verified on the Mac. Samsung runtime remains unmeasured.
