import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    userName: {
        type: String,
        required: true
    },
    doctorId: {
        type: String, // String ID for doctors if they are not in DB, otherwise ObjectId
        required: true
    },
    doctorName: {
        type: String,
        required: true
    },
    rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5
    },
    comment: {
        type: String,
        required: true,
        maxlength: 2000
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

reviewSchema.index({ user: 1, doctorId: 1 }, { unique: true }); // one review per patient per doctor

const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);

export default Review;
