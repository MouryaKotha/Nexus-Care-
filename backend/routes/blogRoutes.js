import express from 'express';
import { getArticles, getArticleById, createArticle } from '../controllers/blogController.js';
import { protect, admin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParam } from '../validators/common.js';
import { articleSchema } from '../validators/misc.js';

const router = express.Router();
router.get('/', getArticles);
router.get('/:id', validate(idParam, 'params'), getArticleById);
router.post('/', protect, admin, validate(articleSchema), createArticle);
export default router;
