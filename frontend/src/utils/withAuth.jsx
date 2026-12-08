import { useContext } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AuthContext } from "../contexts/AuthContext";

const withAuth = (WrappedComponent) => {
    const AuthComponent = (props) => {
        const { token } = useContext(AuthContext);
        const location = useLocation();
        if (!token) return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
        return <WrappedComponent {...props} />;
    };

    return AuthComponent;
};

export default withAuth;
