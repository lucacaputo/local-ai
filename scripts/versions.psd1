# Pinned versions for the local AI stack (backlog decision-002). Used by scripts\install.ps1.
# Bump deliberately: change the version AND the hash, then rerun install.ps1.
@{
  LlamaCpp = @{
    # b13083 (TASK-048, TASK-055): Qwen4-35B-A3B needs v1.1.1+; faster than b11719 on Qwen3.8 with 0.8 GB less VRAM
    Build   = 'b13083'
    Cuda    = '13.5'
    Archive = 'llama-b13083-bin-win-cuda-13.5-x64.zip'
    Sha256  = '4e3e1c82c8f9ff1ee37ed28a08c266b671462c4343e9c994b8b27363797474dc'
    Url     = 'https://github.com/ggml-org/llama.cpp/releases/download/b13083/llama-b13083-bin-win-cuda-13.5-x64.zip'
    CudaRt  = @{
      Archive = 'cudart-llama-bin-win-cuda-13.5-x64.zip'
      Sha256  = 'c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba'
      Url     = 'https://github.com/ggml-org/llama.cpp/releases/download/b13083/cudart-llama-bin-win-cuda-13.5-x64.zip'
    }
    Dir     = 'llama.cpp-b13083'   # config\llama-swap.yaml and scripts\ai-up.ps1 refer to this folder
  }
  LlamaSwap = @{
    Version = 'v265'
    Archive = 'llama-swap_265_windows_amd64.zip'
    Sha256  = '80b61f4e980a11e659d5c8973f8b72f22cc5f68eaa33e28645ff67c16763bcc9'
    Url     = 'https://github.com/mostlygeek/llama-swap/releases/download/v265/llama-swap_265_windows_amd64.zip'
    Dir     = 'llama-swap-v265'
  }
  LiteLlm = @{ Version = '1.106.0'; Python = '3.12'; VenvDir = 'litellm-venv' }
  Uv      = @{ Version = '0.13.1'; WingetId = 'astral-sh.uv' }
  Tailscale = @{ Version = '1.104.1'; WingetId = 'Tailscale.Tailscale' }
  # Client for local models (TASK-035, TASK-038); installed with npm, so Node.js is a prerequisite. Same pin on the Mac.
  OpenCode = @{ Version = '1.19.3'; Npm = 'opencode-ai' }
  # Agent sandboxes (TASK-041, decision-011): Docker Desktop with the WSL2 backend is checked, not installed (it needs
  # WSL2 and a restart). The image is built from sandbox\Dockerfile, which pins OpenClaw's own image by digest
  # (extended-stable line, with Playwright's Chromium); install.ps1 checks the two agree.
  DockerDesktop = @{ Version = '4.98.0'; WingetId = 'Docker.DockerDesktop' }
  # The Google containers (decision-016, TASK-046): the relay (sandbox\google\relay) and workspace-mcp, whose version is
  # pinned in sandbox\google\workspace-mcp\Dockerfile (label local-ai.workspace-mcp)
  Sandbox = @{ Image = 'local-ai/sandbox'; Gate = 'local-ai/sandbox-gate'; OpenClaw = '2026.9.36'; Chromium = 'chromium-1243 (Playwright)'
    GoogleRelay = 'local-ai/google-relay'; WorkspaceMcp = 'local-ai/workspace-mcp'; WorkspaceMcpVersion = '2.2.0' }
  # One entry per model file; Name is the llama-swap / LiteLLM model that serves it (config\llama-swap.yaml).
  Models  = @(
    @{
      Name   = 'local-coder'   # also serves local-light (alias); carries the MTP head (blk.64.nextn.*), TASK-033/036
      File   = 'Qwen3.8-27B-UD-Q6_K.gguf'
      Url    = 'https://huggingface.co/unsloth/Qwen3.8-27B-GGUF/resolve/main/Qwen3.8-27B-UD-Q6_K.gguf'
      Size   = 21983677344
      Sha256 = 'c9c206812fbe4ac7b76a729e25928b63f2ae89d37f69da7a71c20aec763cd436'
    }
    @{
      Name   = 'local-coder-vision'   # vision projector for the same Qwen3.8 file (--mmproj), TASK-039
      File   = 'Qwen3.8-27B-mmproj-F16.gguf'
      Url    = 'https://huggingface.co/unsloth/Qwen3.8-27B-GGUF/resolve/main/mmproj-F16.gguf'
      Size   = 927607488
      Sha256 = 'cbb841a9ee0636b2ec172f5bb8df2ea8dfeb01e90fe7c6126581d662a0b4e43e'
    }
  )
  MinCudaVersion = '13.0'   # the llama.cpp build is CUDA 13.5; CUDA 13 minor-version compatibility
  MinComputeCapability = '12.0'   # Blackwell (sm_120)
}
