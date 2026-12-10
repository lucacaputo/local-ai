# TASK-056 trial: the sandbox image built from this branch (new guard), with a Qwen4 copy of config/openclaw.json5.
#   docker build -t local-ai/sandbox:build-056 -f sandbox/Dockerfile .
#   docker build -t local-ai/sandbox:latest -f spike/task-056/Dockerfile .
FROM local-ai/sandbox:build-056
USER root
COPY spike/task-056/openclaw.json5 /etc/openclaw/openclaw.json5
RUN chown root:root /etc/openclaw/openclaw.json5 && chmod 0444 /etc/openclaw/openclaw.json5
USER node
