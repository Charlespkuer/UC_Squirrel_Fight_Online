#!/bin/sh
# 兼容旧 unit：内存水位逻辑已迁到 server/memguard.js，这里只做转交，避免两套策略并存。
exec /opt/node22/bin/node /opt/ssdz/server/memguard.js "$@"
