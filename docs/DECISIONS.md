# Decisions and environment

## Discovery on 12 December 2026

| Item | Result |
|---|---|
| Host | Windows 11 Home, Intel Core i5-1235U, 12 logical processors |
| Resources | 15.68 GiB RAM and about 118 GiB free on C: |
| Local Java and Maven | Temurin 17.0.20.1 and Maven 3.9.15 |
| Frontend toolchain | Node 24.15.0 and npm 11.12.1 |
| Container tooling | Docker CLI 28.4.0 and Compose 2.39.4. Docker Linux engine pipe was unavailable when probed. |
| Media tooling | FFmpeg and FFprobe were absent from PATH |
| Occupied project ports | 8080 and 3306. Keep container ports and use Compose DNS. Publish the frontend on an available configurable loopback port. |
| Git | Git 2.44.0. Initialized a dedicated repository under C:\Projects\ClipStream. |

## Compatibility and open points

- The specified families are Java 21, React 19, Spring Boot 3.5.x, Spring Cloud 2025.0.x and MySQL 8. Use Java 21 build and runtime images and FFmpeg/FFprobe inside the Video image.
- Backend candidate pins are Spring Boot 3.5.15, Spring Cloud 2025.0.3 and Springdoc 2.8.17. Spring's published release pairs the first two. Springdoc's compatibility table includes 2.8.x for Boot 3.5. Maven resolution and service startup remain Phase 2 verification. [Spring Cloud release](https://spring.io/blog/2026/06/11/spring-cloud-2025-0-3-aka-northfields-has-been-released/) · [Springdoc compatibility](https://springdoc.org/v2/faq.html)
- Spring Cloud 2025.0 open-source support ended on 30 June 2026. Preserve the specified family for the current development stack. A move to a supported generation needs a scope decision. [Spring Cloud release](https://spring.io/blog/2026/06/11/spring-cloud-2025-0-3-aka-northfields-has-been-released/)
- The specification expects explicit publication from the UI and omits a publish endpoint. Proposed contract is `POST /api/videos/{id}/publish` for the owner. Successful processing makes the clip ready for publication. Publication authorizes public media and emits `video.published`. Confirm during API design.
- The production-scale PDF was referenced by the specification and was unavailable in this request. Use the supplied assumptions for the planned future architecture write-up.
- Design review uses local HTML, CSS and JavaScript with in-memory sample state. The original AI-generated poster is bundled. No external assets or packages are required to view the prototype.

## React and local infrastructure decisions

- The user approved the prototype and requested React. Keep the offline prototype for the design record and implement the application in the separate Vite workspace using React 19, TypeScript, React Router and Tailwind.
- Docker Desktop started successfully. The Java build uses Temurin 21 inside Compose. A separate Maven compile with the host Java 17 override is a compatibility check only.
- The unprivileged nginx image listens on container port 8080. The browser connects through frontend port 4173 by default. The gateway uses container port 8080, with a loopback binding on port 18080 to support the Vite development proxy.
- MySQL and RabbitMQ provision generated credentials from the ignored local .env. MySQL grants each application account access to its own schema. Redis is disposable and capped at 64 MB. Image references and npm direct dependencies are pinned.
