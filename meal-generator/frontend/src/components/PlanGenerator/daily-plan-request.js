export async function requestDailyPlan({ request, setPlan, setError }) {
  setPlan(null);
  setError(null);
  try {
    const response = await request();
    const data = await response.json();
    if (!response.ok) {
      setError({ message: data.message || 'Server error' });
      return;
    }
    setPlan(data);
  } catch {
    setError({ key: 'no_server' });
  }
}
