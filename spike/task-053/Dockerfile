# TASK-053 trial: the installed sandbox image with config/openclaw.json5 replaced by the Qwen4 trial copy
# (openclaw.google.json5 includes it, so both configs name local/local-qwen4). Built as local-ai/sandbox after the
# original is tagged local-ai/sandbox:pre-053; retag that back to undo.
FROM local-ai/sandbox:pre-053
USER root
COPY spike/task-053/openclaw.json5 /etc/openclaw/openclaw.json5
RUN chown root:root /etc/openclaw/openclaw.json5 && chmod 0444 /etc/openclaw/openclaw.json5
USER node
