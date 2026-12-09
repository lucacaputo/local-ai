---
id: m-9
title: "Qwen4 35B-A3B: a faster coding model with a larger window"
---

## Description

Try Qwen4-35B-A3B (released 2026-12-04, Apache 2.0, mixture of experts with about 3-4B active parameters per token, a native window of about 1M tokens, image and video input) as the local coding model, and decide between replacing Qwen3.8 27B, a hybrid (Qwen4 for coding in Claude Code and OpenCode, Qwen3.8 27B with vision for OpenClaw), or staying as we are. Every step is measured on the home PC (RTX 5090 32 GB, Ryzen 7 7800X3D, 31 GB RAM) against Qwen3.8's numbers (TASK-033, TASK-034, TASK-036, TASK-039, TASK-045).
