# A user's Google relay (TASK-044, TASK-046, decision-016/017): the only holder of the user's Google token, and the
# approval page for the calls it holds. No dependencies, run by Node's type stripping, like the gate.
# Built by scripts\sandbox.ps1 build (context: sandbox\google\relay). Secrets come from a read-only volume (/secrets).
FROM node:22.19.0-alpine3.22@sha256:d2166de198f26e17e5a442f537754dd616ab069c47cc57b889310a717e0abbf9
WORKDIR /relay
RUN echo '{"type":"module"}' > package.json
COPY relay.ts rules.ts ./
USER node
EXPOSE 8080 8090
CMD ["node", "relay.ts"]
