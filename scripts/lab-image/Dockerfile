FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
RUN apk add --no-cache git chromium font-noto-cjk
WORKDIR /kit
RUN npm install --ignore-scripts --no-fund --no-audit esbuild@0.25.12 playwright-core@1.59.1 three@0.187.0 @dimforge/rapier3d-compat@0.21.0 recast-navigation@0.44.0 react@19.2.4 react-dom@19.2.4 && ln -s /kit/node_modules /node_modules
COPY . /kit/
ENV HOME=/tmp CHROME_BIN=/usr/bin/chromium PATH="/kit/node_modules/.bin:${PATH}"
USER node
WORKDIR /work
CMD ["sleep","infinity"]
