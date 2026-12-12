import React from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import { Layout } from './components/Layout';
import { NavigationProvider } from './context/NavigationContext';
import { Dashboard } from './pages/Dashboard';
import { NewDeployment } from './pages/NewDeployment';
import { DeploymentDetail } from './pages/DeploymentDetail';
import { About } from './pages/About';

function App() {
  return (
    <BrowserRouter>
      <NavigationProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/new" element={<NewDeployment />} />
            <Route path="/deployments/:id" element={<DeploymentDetail />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </NavigationProvider>
    </BrowserRouter>
  );
}

export default App;
