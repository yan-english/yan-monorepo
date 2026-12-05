import axios from 'axios';
import { envService } from '../services/EnvService';

const options = {
    baseURL: `${envService.getBackendUrl()}/api`,
    timeout: 10_000,
};

// Public auth commands have their own transport so a rejected credential never
// enters the protected request retry path.
export const authTransport = axios.create(options);
const axiosInstance = axios.create(options);

export default axiosInstance;
