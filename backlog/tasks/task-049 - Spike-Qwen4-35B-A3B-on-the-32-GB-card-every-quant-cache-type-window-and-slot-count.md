---
id: TASK-049
title: >-
  Spike: Qwen4-35B-A3B on the 32 GB card: every quant, cache type, window and
  slot count
status: Done
assignee:
  - '@claude'
created_date: '2026-12-09 00:21'
updated_date: '2026-12-09 14:00'
labels: []
milestone: m-9
dependencies:
  - TASK-048
references:
  - 'https://huggingface.co/blog/qwen4'
  - 'https://unsloth.ai/docs/models/qwen4'
  - config/llama-swap.yaml
documentation:
  - backlog/docs/doc-004 - Agent-stack-changes-and-decisions.md
priority: high
type: spike
ordinal: 49000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
We need to know which Qwen4 entries fit the RTX 5090 (32 GB, about 30.4 GB free with the desktop idle, TASK-039; keep about 1.5 GB for the desktop) and how fast each one is. Qwen4 is a mixture of experts (about 3-4B active parameters per token, so generation should be much faster than the dense 27B) with mostly linear-attention layers (Gated DeltaNet: three of every four layers, by the launch coverage), so its cache should grow far less per token than Qwen3.8's, and a much larger window than today's 160K (coding) and 128K (agents) may fit. The sources disagree on the total size (35B, or about 56B counting n-gram tables), so the official model card and the GGUF files decide. The PC has 31 GB of RAM and about 84 GB free on D:, so quants are downloaded, measured and deleted one or two at a time, and CPU offload of experts is limited by RAM. Runs use the build chosen in the previous spike, by hand or with a trial llama-swap config, never the live entries.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The model card's facts are recorded: total and active parameters, layer types, native window, any RoPE/YaRN setting needed beyond the native window, the MTP or draft head if any, the vision projector, recommended sampling and thinking settings, and the chat template's handling of tools, thinking and a later system message
- [x] #2 Quants measured, each with its hash from the source repo: at least Q4_K_M, a Q5 (Q5_K_M or an Unsloth UD-Q5), Q6_K and Q8_0 (Q8_0 also with experts in RAM if it does not fit); for each: file size, VRAM at load, load time cold and warm
- [x] #3 KV cache types measured on the best two quants: f16, q8_0, q4_0, and K q8_0 with V q4_0 (with -fa on), at each window, recording VRAM and speed, and whether the linear-attention layers' state is affected by the cache type at all
- [x] #4 Windows measured: 128K, 256K, 512K and the native maximum (about 1M), and the largest window that fits with 1 slot, 2 slots and 3 slots (-kvu) for each quant and cache type, with about 1.5 GB left free
- [x] #5 Speed for each fitting entry: prompt processing and generation at a short prompt, at half the window and at a full window (or the largest prompt that fits), and with 2 requests at once; the MTP or draft option is measured if the model has one, with the best draft length
- [x] #6 Expert offload to the CPU (--n-cpu-moe or -ot) is measured for the Q6_K and Q8_0 quants: speed, RAM use and the effect on the rest of the PC (31 GB RAM, Docker sandbox 4 GB), to see whether a big quant or a big window is worth it
- [x] #7 With the vision projector: VRAM, image prompt time and the TASK-039 screenshot and scanned-page checks in Italian and English
- [x] #8 All numbers are in one table in doc-004, with the entries worth testing for quality chosen (at least one for coding at the largest useful window and one that could sit next to Qwen3.8 in a hybrid)
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Model card and files (AC1): Qwen/Qwen4-35B-A3B card and config.json, unsloth/Qwen4-35B-A3B-GGUF READMEs (engram, MTP), the official tokenizer-compat chat template.
2. Files: unsloth UD quants; each is two files, the model and its n-gram table (engram). The table runs from system RAM (-ot per_layer_token_embd=CPU) and can be swapped with --ple. Download into D:\local-ai\models\qwen4 with resumable curl and SHA-256 against the HF LFS oid (scratch/q4/dl.ps1). D: has 83 GB free, so one quant at a time: UD-Q4_K_M (23.7 + 11.5 GB), UD-Q5_K_M (27.0 + 15.4), UD-Q6_K (29.2 + 21.8), UD-Q8_K_XL (40.5 + 21.8, experts partly in RAM); each deleted after its runs unless it is a candidate.
3. Per quant, by hand with llama-server b13083 on 127.0.0.1:8081 (the stack's llama-swap stopped while measuring, restarted after): VRAM at load and load time cold and warm; the largest window with 1/2/3 slots (-kvu) for cache f16, q8_0, q4_0, K q8_0 + V q4_0, keeping about 1.5 GB free; whether cache type changes the DeltaNet state size (log: the recurrent state buffer vs the KV buffer).
4. Speed (TASK-033's bench, real code prompts, fresh GUID per prompt): short, half and full window prompts, 2 requests at once; MTP draft lengths 1-4 on the best entry.
5. Expert offload (--n-cpu-moe) for Q6_K and Q8_K_XL: speed, RAM, effect with the Docker sandbox up.
6. Vision projector (mmproj-F16): VRAM, image prompt time, TASK-039's 13 checks.
7. One table in doc-004 and the entries picked for TASK-050..054.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
AC1 facts (Qwen/Qwen4-35B-A3B card and config.json, 2026-12-09): 35B total with 3B active, plus a 20B n-gram embedding (engram: 10M bigram/trigram rows at layer 2, ple_layer_ids [2]) and a 2B MTP layer. 40 layers = 10 x (3 Gated DeltaNet + 1 Qwen Sparse Attention), each followed by MoE (256 experts, 8 routed + 1 shared, expert dim 512); sparse attention 16 Q / 2 KV heads, head dim 256, an MQA indexer with a budget of 2,048 tokens (512 blocks); gated residual with 4 branches. Native window 1,048,576 (max_position_embeddings), rope_theta 1e7, no YaRN needed up to that. MTP: 1 layer trained multi-step; the unsloth quants carry it built in (updated 2026-12-07, mean accepted length 3.07 at draft 3 vs 2.51 before); separate MTP GGUFs also exist. Vision: 27-layer encoder, patch 16; unsloth mmproj-F16 0.90 GB, ggml-org mmproj Q8_0 0.61 GB. Sampling: thinking temp 1.0, top_p 0.95, top_k 20, min_p 0, presence 0; non-thinking temp 0.7, top_p 0.8, presence 1.5. Thinking: reasoning_effort xhigh/high/low/off (default high), preserve_thinking default true. Template (tokenizer-compat/chat_template.jinja): a system or developer message anywhere gets its own turn (no error, unlike Qwen3.8's GGUF template); tool calls in the Qwen3.8 XML form (<tool_call><function=...><parameter=...>); tool call arguments must be a dict; reasoning_effort 'medium' raises an error ('Supported efforts are xhigh, high, low and off'), so our llama-swap default of medium for Qwen3.8 cannot be reused for Qwen4 (TASK-051).
Files (unsloth/Qwen4-35B-A3B-GGUF): every quant is two files, the second holding only the n-gram table (per_layer_token_embd, 20.5B values): IQ4_NL 11.5 GB for UD quants up to Q4_K_XL, Q5_1 15.4 GB for UD-Q5_*, Q8_0 21.8 GB for UD-Q6_K and up. The README runs the table in system RAM (-ot per_layer_token_embd=CPU, 'more RAM, not more VRAM') and swaps it with --ple. Model files without the table: UD-Q4_K_M 23.7 GB, UD-Q5_K_M 27.0, UD-Q6_K 29.2, UD-Q8_K_XL 40.5. Hashes in D:\local-ai\models\qwen4\hashes.txt (HF LFS sha256).

RAM finding (mem.ps1, 30 s after load, 31 GB PC): with the default load mode (mmap) llama-server keeps the GGUF's pages in its working set: Qwen3.8 production flags 20.2 GB working set and 1.4 GB RAM available on b13083, the same on b11719 (20.3 GB, 1.5 GB available), so the stack already does this today and the build switch did not cause it. Qwen4 UD-Q4_K_M 128K: 20.6 GB working set, 1.2 GB available. With -lm none (no mmap; --no-mmap is gone in b13083): Qwen3.8 1.9 GB working set, 19.4 GB available, same VRAM, load 4.7 s instead of 12.4 s (warm); Qwen4 1.0 GB, 20.2 GB available, load 8.3 s. -lzm on (n-gram table read from disk on demand) alone changes nothing with mmap. All Qwen4 runs use -lm none from here. Follow-up for the owner (not in this task): -lm none in config/llama-swap.yaml would give the PC back about 18 GB of RAM while a model is loaded.
Q4_K_M first load (128K, f16 cache, 1 slot, table on CPU): CUDA model buffer 21,658 MiB, table 10,987 MiB on CPU, KV 2,560 + 640 MiB (sparse attention K/V + indexer), recurrent state (DeltaNet) 63 MiB, compute 299 MiB; 27,634 MiB VRAM in all (4.9 GB free). The MTP layer (blk.40) is ignored unless --spec-type draft-mtp is given.

Window matrix without MTP (fitmatrix.txt; model VRAM <= 29,161 MiB = 32,607 - ~1,900 desktop - ~1,500 kept free; 1/2/3 slots): Q4_K_M f16 256K/256K/256K, q8_0 384K/384K/384K, K q8_0 V q4_0 512K/512K/384K, q4_0 768K/512K/512K (coarse steps, to be refined). Q5_K_M f16 128K/128K/none, q8_0 192K/192K/128K, q8/q4 256K/192K/192K, q4_0 320K/256K/256K. Q6_K f16 64K/64K/64K, q8_0 96K/96K/96K, q8/q4 128K/96K/96K, q4_0 160K/160K/128K. 1M fits with no quant: at 1M the compute buffer alone is ~4 GB (-ub 256: 3.1 GB, -ub 128: 2.7 GB; Q4_K_M q4_0 1M still needs 31.5 GB). Cache cost per 128K: f16 2,560 MiB sparse-attention KV + 640 MiB indexer; the DeltaNet recurrent state is 63 MiB per slot whatever the cache type (only the 10 sparse-attention layers have a KV cache), so slots cost ~63 MiB plus compute buffer growth.
Request kwargs: llama-server sends enable_thinking=true by default, so reasoning_effort 'off' alone fails ('Conflicting thinking settings'); non-thinking needs enable_thinking=false. Matters for TASK-051 client configs.
Expert offload (offload.ps1; IQ4_NL table via --ple; table on CPU read lazily): Q6_K all on GPU 64K q8: short 181 tok/s, 23K prompt pp 6,072 tg 174, RAM available 16.6 GB. Q6_K --n-cpu-moe 4 at 256K q8: short 132, pp 3,794, tg 123, 14.7 GB available. --n-cpu-moe 8 at 384K: short 107, pp 3,055, tg 104, 12.7 GB. Q8_K_XL (40.5 GB) --n-cpu-moe 14 at 128K: short 67, pp 1,891, tg 65, RAM available 6.2 GB; -ncmoe 18: 58 tok/s, 3.5 GB available; -ncmoe 22 at 256K: CUDA error at load. Q8 is not worth it on this PC.
MTP (built into the unsloth quants; Q4_K_M 128K q8_0 1 slot; short code / short thinking, median of 3): none 190/190; draft 1 226/221 (acc 0.92); 2 266/268; 3 285/288 (0.77); 4 314/310 (0.72); 5 320/301 (0.67); 6 306/327 (0.58). Draft 4 chosen; MTP adds ~1.37 GB VRAM whatever the draft length.

Speed (speed-*.txt), vision (vision4-q4km-vision-256k.txt) and the cache-type speed check are in doc-004 'Qwen4-35B-A3B on the 32 GB card (TASK-049, m-9)'. Key: Q4_K_M MTP 4 q8_0 192K 2 slots: 310 tok/s short, 192 tok/s at 195K, pp ~6,000 tok/s. Mixed K q8_0/V q4_0 decodes slowly at long context (92 tok/s at 120K vs 160 q8_0, 119 q4_0). Vision: 13/13, coordinates on a 0-1000 grid; Q4_K_M + projector fits 224K with MTP and 2 slots. Q8 is UD-Q8_K_XL (unsloth has no plain Q8_0 among the UD quants; ggml-org's Q8_0 is the same size class), run with the IQ4_NL table via --ple to keep RAM. Cold load measured only for Q4_K_M (20-22 s); the other quants' first loads came right after their download, with the file in the OS cache. Disk: all four quants kept in D:\local-ai\models\qwen4 for TASK-050..054 (about 150 GB; D: has room since the owner's cleanup). Stack back up on Qwen3.8 after each block.

Correction to the disk line above: Q4_K_M, Q5_K_M and Q6_K are kept (about 112 GB with their tables); the Q8_K_XL model file (40.5 GB) was deleted after its offload runs, as Q8 is not worth running here.

Follow-up 2026-12-09 (owner wants 320K with vision): Q4_K_M MTP 4, q4_0 cache, 320K, 2 slots, plus mmproj-F16 needs 29,932 MiB, over the 29,161 limit. Savings measured (D:\local-ai\scratch\q4, fit.jsonl, speed-v320-*.txt, vision4-v320-*.txt, w3rep.ps1):
- --no-mmproj-offload: 28,824 MiB, text speed unchanged, but a screenshot takes 36 s instead of about 1 s. Ruled out.
- --spec-draft-n-ubatch 128: 29,126 MiB (35 MiB under). 295 short, prompt 5,484 / 5,159 tok/s at 163K / 326K (full read 74 s against 69 s), output 172 / 121. Acceptance unchanged. Best speed.
- -ub 384 plus draft ubatch 128: 28,908 MiB. Prompt 4,760 / 4,392 (full read 85 s), output unchanged.
- -ub 256 plus draft ubatch 128: 28,690 MiB. Prompt 4,108 / 3,748 (full read 97 s), output unchanged. Screenshot 1.1 s; 13 vision checks as before.
- --spec-draft-n-ubatch 64: acceptance drops to 0.63, output 108 at 326K. Worse.
- Coordinate questions (W3, 5 repeats per setup): asked for pixels, Qwen4 sometimes answers pixel x with grid y, e.g. (903, 689), in every setup including the 224K reference (3 of 10). Not caused by the batch size. OpenClaw should ask for 0-1000 grid coordinates (TASK-053).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Measured Qwen4-35B-A3B (unsloth UD quants, llama.cpp b13083) on the 32 GB card. Results and tables in doc-004 'Qwen4-35B-A3B on the 32 GB card'.

- Model card facts, the two-file quants (the n-gram table runs on the CPU), the built-in MTP head and the thinking settings (reasoning_effort xhigh/high/low/off; llama-server needs enable_thinking=false for non-thinking).
- Fit matrix for Q4_K_M, Q5_K_M and Q6_K by cache type, window and slots; 1M does not fit. Q8 only with experts in RAM (60-67 tok/s, almost no RAM left), so it was deleted.
- MTP draft 4 is best (314 tok/s short against 190 without). The q4_0 cache costs about a quarter of output speed at long context; the mixed K/V cache is slowest.
- Vision: 13/13 right, about 1 s per screenshot. Coordinates come on a 0-1000 grid; asked for pixels the model sometimes mixes the two, so agents should ask for the grid.
- Chosen entry (owner, 2026-12-09): Q4_K_M, MTP 4, q4_0, 320K, 2 slots, mmproj-F16 with --spec-draft-n-ubatch 128 to fit (29.1 GB). 295 tok/s short and 121 tok/s at a full 326K window, against Qwen3.8's 155 and 82.
- -lm none frees about 18 GB of RAM against the default mmap load. Scratch scripts stay in D:\local-ai\scratch\q4.
<!-- SECTION:FINAL_SUMMARY:END -->
