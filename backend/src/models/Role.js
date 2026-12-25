'use strict';

const mongoose = require('mongoose');

const roleSchema = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    name: {
      type: String,
      required: [true, 'Role name is required'],
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    key: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: { type: String, maxlength: 300, default: '' },
    permissions: [{ type: String, trim: true }],
    isSystem: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

roleSchema.index({ organization: 1, key: 1 }, { unique: true });

module.exports = mongoose.model('Role', roleSchema);
