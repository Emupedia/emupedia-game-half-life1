# The Opposing Force game libraries: hlsdk-portable.Dockerfile for the opfor branch (build-opfor.sh). The compiler image and the pinned date are the same.
FROM emscripten/emsdk:4.0.17@sha256:10ee8f470c016ddb23d0f04d45bed7b4c3e896f88b135976bbc80751bc7f7825

WORKDIR /hlsdk-portable
COPY build-date.h /build/build-date.h
COPY hlsdk-portable .
ENV EMCC_CFLAGS="-Wno-builtin-macro-redefined -include /build/build-date.h"
ARG JOBS
# without emconfigure: the branch's build scripts name emcc and em++ themselves, and find no C++ compiler under that wrapper
RUN ./waf configure --emscripten -T release && \
    ./waf ${JOBS:+-j$JOBS} && \
    ./waf install --destdir out

ENTRYPOINT ["cp", "-r", "/hlsdk-portable/out/.", "/out/"]
