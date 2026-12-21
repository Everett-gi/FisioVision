# syntax=docker/dockerfile:1
# Duas imagens, um arquivo: `--target api` e `--target web`. Rodam em Intel/AMD e em ARM: o que se constrói aqui
# (jar e site) serve para os dois, então a construção usa o processador da própria máquina.

FROM --platform=$BUILDPLATFORM eclipse-temurin:25-jdk-noble@sha256:0538ad255ad3893e3598b0b46f0314ae258481d483428c28f0ec3743602ac210 AS api-build
WORKDIR /src/backend
COPY backend/gradlew backend/settings.gradle.kts backend/build.gradle.kts backend/gradle.properties ./
COPY backend/gradle gradle
RUN --mount=type=cache,target=/root/.gradle ./gradlew --no-daemon dependencies --configuration runtimeClasspath > /dev/null
COPY backend/src src
RUN --mount=type=cache,target=/root/.gradle ./gradlew --no-daemon bootJar \
    && java -Djarmode=tools -jar build/libs/fisiovision.jar extract --layers --destination /out

FROM eclipse-temurin:25-jre-noble@sha256:4d4dcd22a86e89648ddee73ca484ae307df38d26c33a7475fe0b0458d2da2c0e AS api
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --no-create-home app \
    && install -d -o app -g app /data /data/db /data/media /data/backups
WORKDIR /app
COPY --from=api-build /out/dependencies/ ./
COPY --from=api-build /out/spring-boot-loader/ ./
COPY --from=api-build /out/snapshot-dependencies/ ./
COPY --from=api-build /out/application/ ./
COPY content content
USER app
ENV SPRING_PROFILES_ACTIVE=prod
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=180s --retries=4 \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /actuator/health/readiness HTTP/1.0\\r\\n\\r\\n' >&3 && grep -q '\"UP\"' <&3"]
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "--enable-native-access=ALL-UNNAMED", "-jar", "fisiovision.jar"]

FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS web-build
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
# O Vite lê a CSP daqui para testar com a mesma política da produção.
COPY deploy/site.caddy /src/deploy/site.caddy
RUN npm run build

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS web
COPY deploy/Caddyfile deploy/Caddyfile.tunel deploy/site.caddy /etc/caddy/
COPY --from=web-build /src/frontend/dist /srv
