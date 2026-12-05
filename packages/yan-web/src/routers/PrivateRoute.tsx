import React from 'react';
import {Navigate} from 'react-router-dom';
import { useAuthContext } from '../hooks/useAuth';
import SessionCheck from '../components/SessionCheck';

interface PrivateRouteProps {
    children: React.ReactElement;
}

const PrivateRoute: React.FC<PrivateRouteProps> = ({ children }) => {

    const { status } = useAuthContext();
    if (status === 'checking' || status === 'unavailable') return <SessionCheck />;
    return status === 'signed-in' ? children : <Navigate to="/sign-in" replace />;
};

export default PrivateRoute;
