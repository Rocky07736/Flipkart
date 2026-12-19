set -eu
export GIT_LFS_SKIP_SMUDGE=1 GIT_TERMINAL_PROMPT=0
commit=405327c27d78ae9d0dccdb1e2d2426cefc359477
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
git init upstream
cd upstream
git fetch --depth=1 https://github.com/youpi-pg/YouPI-PG.git "$commit"
git checkout --detach FETCH_HEAD
test "$(git rev-parse HEAD)" = "$commit"
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=url.https://github.com/.insteadOf GIT_CONFIG_VALUE_0=ssh://git@github.com/
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
