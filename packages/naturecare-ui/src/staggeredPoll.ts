// Both apps already gate the task on foreground + connectivity. Offset just the first tick
// to spread batches of devices that opened together. Keep the steady rate and original maximum wait.
export function staggeredPoll(task: () => void, period: number) {
  let interval: ReturnType<typeof setInterval> | undefined;
  const first = setTimeout(() => {
    interval = setInterval(task, period);
    task();
  }, period - Math.floor(Math.random() * period / 5));
  return () => {
    clearTimeout(first);
    if (interval !== undefined) clearInterval(interval);
  };
}
