const currentUser = session.user();

if (session.token() && currentUser?.role === 'admin') {
  location.replace('./dashboard.html');
} else {
  location.replace('./login.html');
}
