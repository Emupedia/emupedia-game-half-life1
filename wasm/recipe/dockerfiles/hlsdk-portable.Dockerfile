# Reproducible variant of packages/hlsdk-portable/Dockerfile (upstream, unchanged).
# Changes: the base image is pinned by digest, and EMCC_CFLAGS force-includes build-date.h,
# which pins __DATE__ and __TIME__ to SOURCE_DATE_EPOCH (see build/README.md).
FROM emscripten/emsdk:4.0.17@sha256:10ee8f470c016ddb23d0f04d45bed7b4c3e896f88b135976bbc80751bc7f7825

WORKDIR /hlsdk-portable
COPY build-date.h /build/build-date.h
COPY hlsdk-portable .
ENV EMCC_CFLAGS="-Wno-builtin-macro-redefined -include /build/build-date.h"
RUN emconfigure ./waf configure --emscripten -T release && \
    emmake ./waf && \
    emconfigure ./waf install --destdir out

ENTRYPOINT ["cp", "-r", "/hlsdk-portable/out/.", "/out/"]
