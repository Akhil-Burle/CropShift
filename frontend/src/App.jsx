import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import DisasterZoneDetail from './components/DisasterZoneDetail';
import RouteRequestDetail from './components/RouteRequestDetail';

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/disaster-zones/:id" element={<DisasterZoneDetail />} />
        <Route path="/route-requests/:id" element={<RouteRequestDetail />} />
      </Routes>
    </Router>
  );
}
