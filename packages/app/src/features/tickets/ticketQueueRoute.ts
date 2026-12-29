export const initialRoute = () => {
  const query = new URLSearchParams(location.search);
  return {
    id: query.get('ticket'),
    detail: query.get('ticketView') === 'detail',
  };
};
