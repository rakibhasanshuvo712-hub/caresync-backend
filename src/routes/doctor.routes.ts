import { Router } from 'express';
import { getDoctorById, listDoctors } from '../controllers/doctor.controller';

const router = Router();

router.get('/', listDoctors);
router.get('/:id', getDoctorById);

export const doctorRoutes = router;
