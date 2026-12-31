  // 队列里的每个动作：服务端按到达顺序执行，所以这里也只需 FIFO。
  let chain = Promise.resolve();

  function enqueue(task) {
    const owner = Net.sessionId;
    const next = chain.then(() => {
      ensureSession(owner);
      return task(owner);
    });
    chain = next.then(() => undefined, () => undefined);
    return next;
  }

  function resetActionQueue() {
    chain = Promise.resolve();
  }
