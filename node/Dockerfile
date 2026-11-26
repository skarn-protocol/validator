# Skarn Network — validator node (Skarn L1 on Avalanche Fuji).
# Validated stack: avalanchego v1.15.3 (Helicon, protocol 47) + subnet-evm plugin v1.15.3.
# subnet-evm was grafted into avalanchego, so the plugin ships in the SAME avalanchego release.
# The user runs the node by setting ONLY PUBLIC_IP (their server's public IP).
# The node generates its own identity (NodeID + BLS) in the volume — no keys ship in the image.
# It bootstraps from Fuji's official network (no custom genesis) with partial sync.
FROM ubuntu:22.04
ARG TARGETARCH=amd64
ARG AVER=v1.15.3

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# avalanchego (arch conforme a plataforma do build)
RUN curl -fsSL -o /tmp/a.tgz https://github.com/ava-labs/avalanchego/releases/download/${AVER}/avalanchego-linux-${TARGETARCH}-${AVER}.tar.gz \
  && case "$TARGETARCH" in \
       amd64) echo '1479ec72831781b306aee1d370f7590e31c2e911dc2676b71eddace6826559dd  /tmp/a.tgz' ;; \
       arm64) echo '0f2e80df0fc0c6667bcd41a39476bc6297b908a971a8d468dc9c95b5049840cd  /tmp/a.tgz' ;; \
       *) exit 1 ;; \
     esac | sha256sum -c - \
  && mkdir -p /tmp/a && tar -xzf /tmp/a.tgz -C /tmp/a \
  && install -m0755 "$(find /tmp/a -type f -name avalanchego | head -1)" /usr/local/bin/avalanchego \
  && rm -rf /tmp/a.tgz /tmp/a

# subnet-evm plugin do MESMO release do avalanchego (as versoes TEM que casar: RPCChainVM protocol),
# instalado como o VMID
# da L1 Skarn (o nome do arquivo TEM que ser o VMID). Dois nomes: o VMID canonico do subnet-evm
# (srEXiWaH..., usado pela chain atual, criada via platform-cli) e o VMID legado por nome (gkfAB6...,
# chains antigas do avalanche-cli).
# IMPORTANTE: baixado pra /opt/skarn/plugins (FORA de /root/.avalanchego, que e o volume). O
# entrypoint copia pro volume a cada boot, senao o volume "sombreia" a imagem e o plugin fica preso
# na versao que populou o volume na 1a vez -> protocol mismatch depois de um update da imagem.
RUN curl -fsSL -o /tmp/s.tgz https://github.com/ava-labs/avalanchego/releases/download/${AVER}/subnet-evm-linux-${TARGETARCH}-${AVER}.tar.gz \
  && case "$TARGETARCH" in \
       amd64) echo '192898ff500fc8be8816fb1aacb58285d2c5ef20a8e9a02a2b66df8fdfbb9c14  /tmp/s.tgz' ;; \
       arm64) echo 'fcac63b3dd97ba01d124cc971c3da19ea208bd02ecfd9b467273bc86354038ff  /tmp/s.tgz' ;; \
       *) exit 1 ;; \
     esac | sha256sum -c - \
  && mkdir -p /tmp/s /opt/skarn/plugins && tar -xzf /tmp/s.tgz -C /tmp/s \
  && install -m0755 "$(find /tmp/s -type f -name subnet-evm | head -1)" \
       /opt/skarn/plugins/srEXiWaHuhNyGwPUi444Tu47ZEDwxTWrbQiuD7FmgSAQ6X7Dy \
  && cp /opt/skarn/plugins/srEXiWaHuhNyGwPUi444Tu47ZEDwxTWrbQiuD7FmgSAQ6X7Dy \
       /opt/skarn/plugins/gkfAB6apjRonXBGLnTVzeB9LG5UPJ5J4yDNfXL87jG57fkMa5 \
  && rm -rf /tmp/s.tgz /tmp/s

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 9650 9651
ENTRYPOINT ["/entrypoint.sh"]
