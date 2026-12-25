'use strict';

const mongoose = require('mongoose');

const whiteboardSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
    title: {
      type: String,
      required: [true, 'Whiteboard title is required'],
      trim: true,
      maxlength: 200,
    },
    elements: { type: [mongoose.Schema.Types.Mixed], default: [] },
    backgroundColor: { type: String, default: '#ffffff' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastEditedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    version: { type: Number, default: 1 },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

whiteboardSchema.index({ owner: 1, updatedAt: -1 });
whiteboardSchema.index({ project: 1, updatedAt: -1 });

module.exports = mongoose.model('Whiteboard', whiteboardSchema);
