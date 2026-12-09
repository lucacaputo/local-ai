# A user's Google tools (decision-016, TASK-043, TASK-046): workspace-mcp 2.2.0 (2026-10-23) in a container of its own
# on the sandbox network, single-user, streamable HTTP on :8000. Dependencies resolved with nothing newer than
# 2026-10-28 (not hash-locked yet). It has placeholder credentials only: its Google calls go to the user's relay
# ("google" on the sandbox network, HTTPS_PROXY), which ends their TLS with a per-user CA that only this container
# trusts (/data/relay-ca.pem), puts the real token on each call and holds risky ones for the user (decision-017).
# pysocks lets httplib2, which the Google API client uses, honour the proxy.
# Built by scripts\sandbox.ps1 build (context: this folder); started by scripts\sandbox.ps1 start for a user who has
# connected Google (scripts\google-connect.ps1).
FROM python:3.12.12-slim-bookworm@sha256:593bd06efe90efa80dc4eee3948be7c0fde4134606dd40d8dd8dbcade98e669c
COPY --from=ghcr.io/astral-sh/uv:0.13.1@sha256:4a1f3666816dafadd20ceb71eac9a7d56d7ef30279f7d64048519ab901ada336 /uv /usr/local/bin/uv
RUN uv pip install --system --no-cache --exclude-newer 2026-10-28T00:00:00Z workspace-mcp==2.2.0 pysocks \
 && rm /usr/local/bin/uv \
 && useradd -u 10001 -m -d /data mcp && mkdir -p /data/creds && chown -R mcp:mcp /data && chmod 700 /data/creds
LABEL local-ai.workspace-mcp="2.2.0"
USER mcp
WORKDIR /data
ENV HOME=/data \
    WORKSPACE_MCP_CREDENTIALS_DIR=/data/creds \
    GOOGLE_CLIENT_SECRET_PATH=/data/client_secret.json \
    WORKSPACE_MCP_HOST=0.0.0.0 \
    WORKSPACE_MCP_PORT=8000 \
    WORKSPACE_MCP_ALLOWED_HOSTS=gws \
    HTTP_PROXY=http://google:8080 HTTPS_PROXY=http://google:8080 http_proxy=http://google:8080 https_proxy=http://google:8080 \
    NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1 \
    SSL_CERT_FILE=/data/relay-ca.pem REQUESTS_CA_BUNDLE=/data/relay-ca.pem HTTPLIB2_CA_CERTS=/data/relay-ca.pem CURL_CA_BUNDLE=/data/relay-ca.pem
EXPOSE 8000
# The extended tier plus create_sheet (adding a tab; TASK-045 B4): the complete tier with its other tools disabled,
# which keeps the local model's tool list short. Sending, sharing and deleting stay on: the relay holds them for the
# user's approval whatever tools are on (decision-017).
CMD ["workspace-mcp", "--single-user", "--transport", "streamable-http", "--tool-tier", "complete", "--tools", "gmail", "calendar", "drive", "docs", "sheets", \
     "--disabled-tools", "get_gmail_threads_content_batch", "batch_modify_gmail_message_labels", "start_google_auth", \
     "get_drive_file_permissions", "check_drive_file_public_access", \
     "insert_doc_image", "update_doc_headers_footers", "batch_update_doc", "inspect_doc_structure", "create_table_with_data", "debug_table_structure", "manage_doc_tab", \
     "manage_sheet_tab", "append_table_rows", "resize_sheet_dimensions", "move_sheet_rows", "list_spreadsheet_comments", "manage_spreadsheet_comment", \
     "manage_conditional_formatting", "manage_named_range"]
