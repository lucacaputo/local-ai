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
  # pinned in sandbox\google\workspace-mcp\Dockerfile (label local-ai.workspace-mcp). Search (TASK-058): SearXNG, pinned
  # by tag and digest in sandbox\searxng\Dockerfile (label local-ai.searxng), and the OpenClaw plugin that uses it
  # (@openclaw/searxng-plugin, the same version as OpenClaw), pinned by version and integrity in sandbox\Dockerfile
  Sandbox = @{ Image = 'local-ai/sandbox'; Gate = 'local-ai/sandbox-gate'; OpenClaw = '2026.9.36'; Chromium = 'chromium-1243 (Playwright)'
    GoogleRelay = 'local-ai/google-relay'; WorkspaceMcp = 'local-ai/workspace-mcp'; WorkspaceMcpVersion = '2.2.0'
    Searxng = 'local-ai/searxng'; SearxngVersion = '2026.12.12-24d2ed53d' }
  # One entry per model file; Name is the llama-swap / LiteLLM model that serves it (config\llama-swap.yaml).
  Models  = @(
    @{
      Name   = 'local-coder'   # also serves local-light (alias); the model with its MTP head (TASK-049/050, TASK-057)
      File   = 'qwen4\Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf'
      Url    = 'https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main/UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf'
      Size   = 23664328800
      Sha256 = 'd37d19099ff3c2eebc58c0bea9e0919fb4a1a4697d61e6081660762489b5f433'
    }
    @{
      Name   = 'local-coder'   # the n-gram table (engram, IQ4_NL), loaded from the first file's name and kept on the CPU
      File   = 'qwen4\Qwen4-35B-A3B-UD-Q4_K_M-00002-of-00002.gguf'
      Url    = 'https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main/UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00002-of-00002.gguf'
      Size   = 11520258240
      Sha256 = '419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4'
    }
    @{
      Name   = 'local-coder'   # vision projector (--mmproj), for the agent sandbox and OpenCode's image input
      File   = 'qwen4\mmproj-F16.gguf'
      Url    = 'https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main/mmproj-F16.gguf'
      Size   = 899283200
      Sha256 = '3805de49141d2695d7d399ec67766b9f9d9b5f7b00050c1f3e78b3793be77ac6'
    }
  )
  MinCudaVersion = '13.0'   # the llama.cpp build is CUDA 13.5; CUDA 13 minor-version compatibility
  MinComputeCapability = '12.0'   # Blackwell (sm_120)
}
