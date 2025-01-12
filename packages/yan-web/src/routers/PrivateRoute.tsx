import React from 'react';
import {Navigate} from 'react-router-dom';
import {useAuthContext} from "../provider/AuthProvider";

interface PrivateRouteProps {
    children: React.ReactElement;
}

const PrivateRoute: React.FC<PrivateRouteProps> = ({ children }) => {

    const {isAuthenticated} = useAuthContext();
    return isAuthenticated() ? children : <Navigate to="/sign-in" />;
};

export default PrivateRoute;
