// Share registration across panels. A failed chunk fetch can retry on the next mount.
export function familyLoader(fetchModule: () => Promise<{ register(): void }>) {
  let loading: Promise<void> | undefined;
  return () => {
    loading ??= fetchModule()
      .then((module) => module.register())
      .catch((error) => {
        loading = undefined;
        throw error;
      });
    return loading;
  };
}
