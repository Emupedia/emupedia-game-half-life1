# Reproducible variant of packages/xash3d-fwgs/Dockerfile at tag xash3d-fwgs@1.2.2 (upstream, unchanged except as noted).
# Changes: the base image is pinned by digest, and EMCC_CFLAGS force-includes build-date.h,
# which pins __DATE__ and __TIME__ to SOURCE_DATE_EPOCH (see ../README.md).
FROM emscripten/emsdk:4.0.23@sha256:86537645c51e44899812d29820ee3b64b96c321ebb2aba4416a04ceeb1bcde62

WORKDIR /xash3d-fwgs
COPY build-date.h /build/build-date.h
COPY xash3d-fwgs .
ENV EMCC_CFLAGS="-s USE_SDL=2 -Wno-builtin-macro-redefined -include /build/build-date.h"
RUN emconfigure ./waf configure --emscripten && \
	emmake ./waf build && \
	emmake ./waf install --destdir ./out
RUN mv ./out/xash.js ./out/raw.js

ENTRYPOINT ["cp", "-r", "/xash3d-fwgs/out/.", "/out/"]
