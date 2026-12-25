'use strict';

const mongoose = require('mongoose');
const crypto = require('crypto');

const meetingSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    title: {
      type: String,
      required: [true, 'Meeting title is required'],
      trim: true,
      maxlength: 200,
    },
    description: { type: String, maxlength: 2000, default: '' },
    roomCode: {
      type: String,
      unique: true,
      default: () => crypto.randomBytes(6).toString('hex'),
    },
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    scheduledAt: { type: Date, required: true, default: Date.now },
    durationMinutes: { type: Number, default: 30, min: 5, max: 480 },
    status: { type: String, enum: ['scheduled', 'live', 'ended', 'cancelled'], default: 'scheduled' },
    waitingRoomEnabled: { type: Boolean, default: true },
    recordingConsentRequired: { type: Boolean, default: true },
    notes: { type: String, maxlength: 10000, default: '' },
    endedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

meetingSchema.index({ host: 1, scheduledAt: -1 });
meetingSchema.index({ participants: 1, scheduledAt: -1 });

module.exports = mongoose.model('Meeting', meetingSchema);
