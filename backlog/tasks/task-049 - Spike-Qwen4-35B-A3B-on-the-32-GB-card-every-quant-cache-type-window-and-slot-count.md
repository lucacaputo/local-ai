---
id: TASK-049
title: >-
  Spike: Qwen4-35B-A3B on the 32 GB card: every quant, cache type, window and
  slot count
status: To Do
assignee: []
created_date: '2026-12-09 00:21'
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
- [ ] #1 The model card's facts are recorded: total and active parameters, layer types, native window, any RoPE/YaRN setting needed beyond the native window, the MTP or draft head if any, the vision projector, recommended sampling and thinking settings, and the chat template's handling of tools, thinking and a later system message
- [ ] #2 Quants measured, each with its hash from the source repo: at least Q4_K_M, a Q5 (Q5_K_M or an Unsloth UD-Q5), Q6_K and Q8_0 (Q8_0 also with experts in RAM if it does not fit); for each: file size, VRAM at load, load time cold and warm
- [ ] #3 KV cache types measured on the best two quants: f16, q8_0, q4_0, and K q8_0 with V q4_0 (with -fa on), at each window, recording VRAM and speed, and whether the linear-attention layers' state is affected by the cache type at all
- [ ] #4 Windows measured: 128K, 256K, 512K and the native maximum (about 1M), and the largest window that fits with 1 slot, 2 slots and 3 slots (-kvu) for each quant and cache type, with about 1.5 GB left free
- [ ] #5 Speed for each fitting entry: prompt processing and generation at a short prompt, at half the window and at a full window (or the largest prompt that fits), and with 2 requests at once; the MTP or draft option is measured if the model has one, with the best draft length
- [ ] #6 Expert offload to the CPU (--n-cpu-moe or -ot) is measured for the Q6_K and Q8_0 quants: speed, RAM use and the effect on the rest of the PC (31 GB RAM, Docker sandbox 4 GB), to see whether a big quant or a big window is worth it
- [ ] #7 With the vision projector: VRAM, image prompt time and the TASK-039 screenshot and scanned-page checks in Italian and English
- [ ] #8 All numbers are in one table in doc-004, with the entries worth testing for quality chosen (at least one for coding at the largest useful window and one that could sit next to Qwen3.8 in a hybrid)
<!-- AC:END -->
