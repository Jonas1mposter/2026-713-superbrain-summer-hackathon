"""
Flask 应用入口
益志领 AI 驱动的志愿者导师全流程管理体系
"""
import os
import sys

# 确保能找到模块
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'services'))

from flask import Flask, send_from_directory, request
from flask_cors import CORS
from config import Config
from models import db


def create_app():
    app = Flask(__name__, static_folder='../frontend/dist', static_url_path='')
    app.config.from_object(Config)

    # 初始化数据库
    db.init_app(app)

    # CORS
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    # 注册蓝图
    from routes.mentors import mentors_bp
    from routes.students import students_bp
    from routes.matching import matching_bp
    from routes.events import events_bp
    from routes.evaluations import evaluations_bp
    from routes.notifications import notifications_bp
    from routes.dashboard import dashboard_bp
    from routes.auth import auth_bp
    from routes.chat import chat_bp
    from routes.courses import courses_bp

    app.register_blueprint(mentors_bp)
    app.register_blueprint(students_bp)
    app.register_blueprint(matching_bp)
    app.register_blueprint(events_bp)
    app.register_blueprint(evaluations_bp)
    app.register_blueprint(notifications_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(chat_bp)
    app.register_blueprint(courses_bp)

    # 健康检查
    @app.route('/api/health')
    def health():
        return {'status': 'ok', 'version': '1.0.0'}

    # 前端路由 fallback —— 所有非 /api 路径都返回 index.html（SPA 支持）
    @app.route('/')
    @app.route('/register')
    @app.route('/mentors')
    @app.route('/students')
    @app.route('/matching')
    @app.route('/events')
    @app.route('/evaluations')
    @app.route('/notifications')
    def index():
        dist = os.path.join(app.static_folder, 'index.html')
        if os.path.exists(dist):
            return send_from_directory(app.static_folder, 'index.html')
        return {'message': 'Mentor AI System API', 'docs': '/api/health'}

    @app.errorhandler(404)
    def not_found(e):
        # API 路径返回 JSON，其他路径返回 index.html（SPA fallback）
        if request.path.startswith('/api/'):
            return {'error': 'Not found', 'path': request.path}, 404
        dist = os.path.join(app.static_folder, 'index.html')
        if os.path.exists(dist):
            return send_from_directory(app.static_folder, 'index.html')
        return {'error': 'Not found'}, 404

    # 创建数据库表
    with app.app_context():
        db.create_all()

    return app


if __name__ == '__main__':
    app = create_app()
    print("=" * 60)
    print("  益志领 AI 导师管理系统")
    print("  API: http://localhost:5000/api")
    print("  健康检查: http://localhost:5000/api/health")
    print("=" * 60)
    app.run(host='0.0.0.0', port=5000, debug=False, threaded=True)
