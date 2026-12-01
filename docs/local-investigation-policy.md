# Local investigation policy experiment

The experiment runs from the offline evaluation command. It requires `--enable-local-policy`. The default calls the existing V1 rules with hosted-safe evidence settings and model access disabled. The hosted API, Android suggestions and review alerts do not import the experiment.

Gemma receives the typed action menu only when there is more than one substantive next action or confirmed evidence conflicts. Routine decisions use rules. Each result updates the facts for the next decision, with at most four steps and one execution per check in a revision. Rules verify evidence, amounts and revisions. An unavailable model, timeout, malformed answer or stale action preserves the rules fallback. A stop or evidence request waits until the available checks have run. A run that exhausts its budget with unchecked work has no calculated scenario.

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

## E2B adapter pilot

This is a separate training experiment with the [4-bit text-only E2B MLX conversion](https://huggingface.co/ddalcu/gemma-4-e2b-it-4bit-textonly/tree/0ac4fb7c45adbadbf71429950cf863bdb5e54fda). Its publisher excluded the vision and audio modules. The pilot preserves the text model weights and learns a small LoRA adapter. Its before-and-after comparison uses that same MLX base and runtime in both arms. The earlier llama.cpp comparisons use a different quantization and execution backend.

The generator uses 80 fictional training prompts and 20 separate validation prompts. Labels come from the rules policy. It excludes exact prompts reachable through any allowed check order in the original held-out cases. The held-out cases are only used for the final before-and-after comparison. The pilot uses rank 4 on Q and output projections in four layers, 24 updates, seed 47, batch size 1, prompt masking and gradient checkpointing. The longest training or validation conversation was 238 tokens.

From `server/`, use the following commands with a separately provisioned MLX environment and checkpoint. The pinned training model's `model.safetensors` SHA-256 is `a3a02fa41f520eef689fa5d3533b36d2208438255ed207430e765e160d530047`. Its tokenizer SHA-256 is `cc8d3a0ce36466ccc1278bf987df5f71db1719b9ca6b4118264f45cb627bfe0f`.

```sh
uv venv --python 3.13 /tmp/fairbill-mlx
uv pip install --python /tmp/fairbill-mlx/bin/python \
  'mlx-lm[train]==0.32.2' 'mlx==0.32.2' 'transformers==5.10.2'
python -m evals.gemma_training_data /tmp/fairbill-lora-data

HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 \
  /tmp/fairbill-mlx/bin/python -m mlx_lm lora -c evals/gemma_e2b_lora.yaml \
  --model /tmp/fairbill-e2b-mlx --data /tmp/fairbill-lora-data --adapter-path /tmp/fairbill-e2b-adapter

HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 \
  python -m evals.measure_gemma_adapter --mlx-python /tmp/fairbill-mlx/bin/python \
  --model /tmp/fairbill-e2b-mlx --adapter /tmp/fairbill-e2b-adapter \
  --output /tmp/fairbill-e2b-adapter-results.json
```

The adapter evaluator uses greedy decoding and the same 32-token limit for both arms. It validates the exact JSON object and existing menu in code and falls back to rules if an answer is unusable. The rate of usable model decisions, completed checks and measured case latency matter more than the training loss by itself.

### Adapter results

The 24-update pilot completed on the Apple M2. It trained about 131,000 parameters, or 0.003% of the model. The resulting adapter file is 526,244 bytes. Validation loss went from 7.747 to 1.389.

| Same MLX base and runtime | Usable actions | Missed important checks | Clean false flags | Redundant checks | Warm Gemma case p50 / p95 | Process-cold first case | MLX peak allocated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Untuned | 0/10 | 0/17 | 0 | 0 | 1.31 / 2.55 s | 9.41 s | 2,699 MiB |
| Rank-4 LoRA | 10/10 | 0/17 | 0 | 0 | 0.64 / 1.44 s | 10.08 s | 2,692 MiB |

The tuned model generated 65 tokens across the ambiguous requests, down from 222. The reported warm p95 fell by about 44%. Cold startup was slower in this run. Both arms chose an acceptable first action on all 14 cases and reproduced the second lab-order result. The untuned arm's case results depended on rules fallback. This pilot supports improved action formatting and warm speed on fictional data. The small holdout and single-host timing do not establish production or Samsung performance. Rules remain the default.

The final parity suite passed 160 backend tests, 42 mobile tests and TypeScript checks. The dataset separation test enumerated every reachable held-out prompt and verified its exclusion from both generated splits. Base weights, the adapter, generated data and raw run artifacts were stored locally outside the source checkout.

### Reversed-order repeat

Run the same adapter command with `--adapter-first` to measure the adapter before the untuned arm. This repeat used the same checkpoint, adapter, runtime and cases. The adapter SHA-256 was `9e8ef3b8219d6d11a84db1bb64c80e213d748c3e639ac5b3ccc796d4bb211720`.

| Same MLX base and runtime | Usable actions | Generated tokens | Warm case p50 / p95 | Process-cold first case | MLX peak allocated |
| --- | ---: | ---: | ---: | ---: | ---: |
| Rank-4 LoRA, run first | 10/10 | 65 | 1.07 / 3.17 s | 19.55 s | 2,691 MiB |
| Untuned, run second | 0/10 | 222 | 1.35 / 2.56 s | 14.25 s | 2,699 MiB |

Each arm reproduced its original action traces, findings and scenarios across all 14 cases. Both completed the 17 important checks with zero clean-case flags or redundant checks. The adapter's usable-action and token gains reproduced, and its warm median was faster in both orders. Warm p95 improved in the first comparison and worsened in the repeat. The reversed-order adapter also exceeded the 15-second cold target. Each warm p95 is the slowest of four model-assisted cases, so the latency measurements do not support a consistent tail-latency improvement. Keep the adapter experimental. The consistent gains came from shorter, valid output. Weight pruning has no measured benefit here.

### E4B transfer check

The text model widths are 2,560 for E4B and 1,536 for E2B. Their layer counts and key/value sharing also differ. Matching parameter names do not establish interchangeable weights. [E2B text configuration](https://huggingface.co/google/gemma-4-E2B-it/raw/main/config.json) · [E4B text configuration](https://huggingface.co/google/gemma-4-E4B-it/raw/main/config.json)

Six fresh fictional cases used group counts beyond the training range. The initial prompts were checked against both previous training splits and the original holdout. With the existing local runtimes and rules fallback, E4B completed 15 of 15 required checks. Tuned E2B completed 13 of 15. The scores are for the full workflow. E4B used constrained JSON through llama.cpp, and E2B used MLX, so this is a behavior probe rather than an isolated comparison of model weights.

Both missed E2B checks came from one early request for a service record. The case still had a line-amount check and a patient-reported service check available. The policy now defers any proposed stop or evidence request while checks remain. It runs the next rules check, then reassesses. This preserves the trained adapter's menu and the four-step budget. The probe examples were kept out of training.

The actual tuned E2B adapter then completed all 32 required checks across the original 14 cases and the six new cases, with zero missed findings, clean-case flags or redundant checks. In the reproduced failure, rules deferred the request and ran the line-amount check. E2B then selected the patient-reported service check before rules requested the record. The parity suite passed 162 backend tests, 42 mobile tests and TypeScript. The results support preserving the existing adapter with this guard. No weight transfer or teacher-based retraining was performed.

### E4B-to-E2B sequence distillation

E4B proposed labels for a separate fictional action-menu set. The verifier accepted 16 of 29 proposals. Ten accepted actions differed from the rules labels. The teacher and rules continuations both reused the same 12 replay rows and 20 validation rows. Each ran 12 updates from the same incumbent adapter at a learning rate of 0.00005. The benchmark cases stayed outside both continuations.

| Adapter | Acceptable first actions | Important checks completed | Usable choices | Generated tokens | Warm case p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Incumbent E2B | 20/20 | 32/32 | 21/23 | 163 | 1.44 / 3.39 s |
| Rules continuation | 20/20 | 32/32 | 21/23 | 165 | 1.50 / 9.55 s |
| E4B-distilled continuation | 20/20 | 32/32 | 21/23 | 167 | 1.48 / 3.45 s |

Each arm produced zero clean-case false flags, redundant checks or missed findings, and withdrew the duplicate question after the second lab order. Android compilation overlapped the benchmark on the Mac, so the small incumbent/distilled differences do not establish a speed change. The incumbent remains the selected adapter. The label and scoring commands are available from `python -m evals.gemma_distillation --help`.

The incumbent four-layer, rank-4 adapter was also exported to a 525,600-byte GGUF and paired with the 2.29 GB E2B UD-IQ2_M base. A standalone Android ARM64 llama.cpp b12864 CPU probe on the Samsung SM-S942B loaded the model and adapter in 1.46 seconds. Three constrained decisions on one fictional 53-token prompt took 1.95, 1.97 and 2.02 seconds after load. This tests checkpoint compatibility and runtime latency for one input. The Mac benchmark and the Android probe use different base quantizations.

## Android coordinator

The ARM64 Android release includes the trained FairBill adapter and the pinned llama.cpp JNI runtime. Its setup screen downloads the 2.29 GB E2B base model directly from the exact Hugging Face revision listed above. Before sign-in, it verifies the full file length and SHA-256 and installs the exact trained adapter. Both files live in private, backup-excluded storage. Interrupted downloads retain a partial file and resume from a verified HTTP byte range, with a full checksum check before any model runs. The app starts on unmetered connections and asks before using a metered connection. A stalled connection or a 15-minute download attempt surfaces Retry and preserves the partial file. The download uses a public URL and carries no FairBill session or bill data.

## Source suggestions in 3.1.0

After a case is reviewed, code builds a menu from eligible checks for supported Tata Memorial Parel rates, insurance settlement evidence and scheme guidance for the patient's profile city. Gemma can order two or three available checks using only action IDs and a fixed case-direction label. Documents, names, prices, and policy text stay out of the model prompt. The app presents the available checks even when the model cannot run. A Parel tariff or matched New India Mediclaim UIN is a prompt to check applicability. The existing review still requires the relevant patient confirmations. Scheme suggestions link to official instructions and live beneficiary or hospital lookup.

The source-routing LoRA continuation used 18 distinct route prompts, upsampled to 54, plus 36 fictional replay examples. Six routing prompts were reserved for validation and six for evaluation. From `server/`, `python -m evals.gemma_source_training prepare /tmp/fairbill-source-data` rebuilds the splits. Use the existing rank-four MLX configuration with 36 steps, learning rate `0.00012`, evaluation and save every 18 steps, and `resume_adapter_file` set to the incumbent safetensors file. Run `python -m evals.gemma_source_training score --help` for the comparison command.

On Apple MLX, both adapters selected the expected source for all six held-out prompt combinations. Both finished all 32 important checks across the existing 20 fictional cases with zero missed findings, false flags on clean cases, or redundant checks. The continuation added one invalid output that required fallback during those legacy workflows. Source-selection median was 334 ms for the incumbent and 320 ms for the continuation in one run, with six observations per arm. This run supports keeping the incumbent adapter and enabling the source workflow. It does not measure inference speed on Android or eligibility accuracy across Indian hospitals and plans.

The app sends a short menu of verified tool names with purpose descriptions. It supplies neither document text nor case or account details. In confirmed reviews, the small ranker orders the existing grounded suggestions and E2B can select which one to show first. In difficult photo intake, it can choose whether to try deskew or the detailed PaddleOCR reader first after the initial ML Kit pass. The existing recognition checks still decide which reading is kept. In Next steps, it can choose between grounded missing-document suggestions when the patient has not set a preference. The device ledger can also prioritize its two supported checks when both apply. A single applicable tool proceeds directly. Model timeouts, unsupported hardware and invalid answers keep the existing code path. The hosted investigator still runs the authoritative case checks, and FairBill's existing rules enforce paise calculations, current evidence, and patient approval.

Run `scripts/build-android.sh` to build the single APK from source. Keep the same Android signing key for updates to existing installations.

### Samsung verification

The earlier install-time-pack QA update installed with the existing QA signing key on the Samsung SM-S942B. Android listed both E2B asset splits, and FairBill opened with the existing session. A shell harness loaded the JNI library extracted from the installed ARM64 split to exercise the real runtime. Four fictional tool menus returned usable in-menu choices. Durations including model load were 4.69 seconds for manual review, 3.42 for OCR ordering, 3.28 for charge review and 4.95 for supporting evidence. The standalone repeat sampled 2.21 GiB peak RSS. Neither benchmark changed app records.

The handset had an existing device ledger, so the UI test stopped before entering or erasing any review data. The harness results cover the packaged native engine. Completing the UI decision path requires a separate empty test ledger or a consented fictional hosted case. The earlier 3.0.0 QA build (version code 14, source commit `545be43`) installed with both model packs. The Samsung opened with the existing session and showed all three 3.0.0 entries in What’s new. The build verified the current checkout against the embedded JavaScript source map after an earlier install revealed stale JavaScript from another worktree. The corrected build ships the same JNI binary exercised in the shell benchmark. The repository checks passed 163 backend tests, 44 mobile tests and TypeScript.

## Hospital-specific action routing

A patient-confirmed selection connects the current review revision to a campus already in FairBill’s directory. The app presents that campus’s assistance desk, the official source, and the treatment-state scheme. A hospital name from the bill header is presented for confirmation. The model receives the allowed action IDs and a brief case direction. The app keeps the action rows in a fixed order while the model marks its suggestion. Code determines the campus, applicable tariff, evidence, destination, and requirements for patient approval.

The hospital LoRA experiment continued from the existing rank-four adapter. It used 34 fictional routing prompts repeated three times and 36 legacy replay prompts. Validation had six source prompts and six replay prompts. The 16 routing test prompts held out entire unordered tool combinations. The first candidate used 24 updates with learning rate 0.00015 and seed 47. The second continued for 24 updates at 0.00008 with seed 71. Both used four validation batches, a 64 MiB MLX cache cap, disabled graph compilation, and prompt masking. No patient documents were used.

From `server/`, `python -m evals.gemma_source_training prepare DATA --hospital` generates the split. Train from `evals/gemma_e2b_lora.yaml` with the settings above and `resume_adapter_file`. The `score --hospital`, `export-adapter`, and `score-gguf` commands compare MLX results, export the rank-four Q/O weights, and score the app’s quantization respectively. The exporter uses NumPy, safetensors, and the GGUF Python package from the pinned llama.cpp source.

| Adapter | Correct / valid on MLX | Correct / valid on the app’s GGUF base |
| --- | ---: | ---: |
| Existing release adapter | 13 / 16 · 16 / 16 | 15 / 16 · 16 / 16 |
| Hospital continuation | 13 / 16 · 14 / 16 | 14 / 16 · 16 / 16 |
| Lower-rate continuation | — | 13 / 16 · 16 / 16 |

The existing adapter and the first candidate each completed 32 of 32 important checks across 20 legacy fictional cases, with zero clean-case false flags or redundant checks. The app keeps the existing adapter and exposes the fourth action when it has a verified campus. The GGUF routing scores use llama.cpp b12864 on Apple Metal. They measure action selection in the test menu. Scheme and hospital eligibility still depend on the official source and patient verification.

The checksum-pinned E4B teacher scored 16 of 16 with the same GGUF runtime, prompt and constrained tool menu. Its median request took 1,589 ms on the Mac, versus 581–593 ms for the existing E2B adapter. The sole E2B miss was a synthetic case that asked for scheme guidance first while a matching tariff was available. The app’s rules put that tariff ahead of scheme guidance when both apply. This benchmark did not show a teacher advantage on a route the app can send. The hospital experiment added no teacher labels or E4B assets to the app. Reproduce the teacher check with `python -m evals.gemma_source_training score-teacher --help`.
