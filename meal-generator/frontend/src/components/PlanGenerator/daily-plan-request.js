export async function requestDailyPlan({ request, setPlan, setError, isCurrent = () => true }) {
  setPlan(null);
  setError(null);
  try {
    const response = await request();
    const data = await response.json();
    if (!isCurrent()) return;
    if (!response.ok) {
      setError({ message: data.message || 'Server error' });
      return;
    }
    setPlan(data);
  } catch {
    if (isCurrent()) setError({ key: 'no_server' });
  }
}
