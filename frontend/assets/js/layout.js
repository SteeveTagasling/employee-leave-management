const user = session.user();

if (!session.token() || user?.role !== 'admin') {
  location.replace('./login.html');
}
