# 领域背景画布降一半（T-171，等 Codex 审）

分支 `art/claude-domain-half`，从 demo e8178df 分出。默认还是原来的 760×1320；网址后面加 `?half=1` 才用 380×660。只缩领域自己的那张背景画布，判定、文字、敌弹、预警都没动。

每张图从左到右两两一组：原画质、降一半，同一个种子、同一时刻，360×640。角色一深一浅是保护时间的闪烁。

重截：`gh workflow run check.yml --ref art/claude-domain-half -f only="domain-half-shots"`
耗时：`-f only="perf-domain-canvas"`，结果补在这里。电脑上的软件渲染，没有真机。
